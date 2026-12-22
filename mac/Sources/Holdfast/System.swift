import Foundation
import HoldCore
import IOKit.ps
import IOKit.pwr_mgt

final class AssertionBackend: PowerBackend {
  private var ids: [IOPMAssertionID] = []
  private let label: String

  init(label: String = "Holdfast timed hold") { self.label = label }

  func acquire(seconds: Int, keepDisplayOn: Bool) throws {
    var types = [kIOPMAssertionTypePreventUserIdleSystemSleep]
    if keepDisplayOn { types.append(kIOPMAssertionTypePreventUserIdleDisplaySleep) }
    var fresh: [IOPMAssertionID] = []
    for type in types {
      var id = IOPMAssertionID(0)
      let result = IOPMAssertionCreateWithDescription(
        type as CFString, label as CFString, nil, nil, nil,
        CFTimeInterval(seconds), kIOPMAssertionTimeoutActionRelease as CFString, &id)
      guard result == kIOReturnSuccess else {
        fresh.forEach { _ = IOPMAssertionRelease($0) }
        throw HoldError.assertionFailed(result)
      }
      fresh.append(id)
    }
    release()
    ids = fresh
  }

  func release() {
    ids.forEach { _ = IOPMAssertionRelease($0) }
    ids = []
  }
}

enum Settings {
  static var directory: URL {
    #if TEST_BUILD
    if let override = ProcessInfo.processInfo.environment["HOLDFAST_HOME"] { return URL(fileURLWithPath: override) }
    #endif
    return FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Holdfast")
  }
  static var devicesFile: URL { directory.appendingPathComponent("devices.json") }

  static var accountFile: URL { directory.appendingPathComponent("account.json") }
  static var web: String { address("HoldfastWebURL", "HOLDFAST_WEB", "web-url") }
  static var relay: String { address("HoldfastRelayURL", "HOLDFAST_RELAY", "relay-url") }

  /// Shipped builds only use the addresses in Info.plist.
  private static func address(_ key: String, _ variable: String, _ file: String) -> String {
    #if TEST_BUILD
    if let value = ProcessInfo.processInfo.environment[variable]
      ?? (try? String(contentsOf: directory.appendingPathComponent(file), encoding: .utf8)) { return value }
    #endif
    return Bundle.main.object(forInfoDictionaryKey: key) as? String ?? ""
  }

  #if TEST_BUILD
  /// A file named power stands in for the real power source: "ac" or "battery", then the percentage and the seconds left
  /// if there are any, such as "battery 16 1620".
  static var simulatedPower: [Substring]? {
    (try? String(contentsOf: directory.appendingPathComponent("power"), encoding: .utf8))?.split(whereSeparator: \.isWhitespace)
  }

  static func setWeb(_ value: String) { write(value, "web-url") }
  static func setRelay(_ value: String) { write(value, "relay-url") }
  private static func write(_ value: String, _ file: String) {
    try? makeDirectory()
    try? value.write(to: directory.appendingPathComponent(file), atomically: true, encoding: .utf8)
  }

  private static var entitlementFile: URL { directory.appendingPathComponent("test-entitlement.json") }
  static var entitlement: TestEntitlement {
    get { (try? JSONDecoder().decode(TestEntitlement.self, from: Data(contentsOf: entitlementFile))) ?? TestEntitlement() }
    set {
      try? makeDirectory()
      try? JSONEncoder().encode(newValue).write(to: entitlementFile, options: .atomic)
    }
  }

  /// A one-word file standing in for something about this Mac: "lid" (open, closed, none) or "thermal" (serious).
  static func simulated(_ name: String) -> String? {
    (try? String(contentsOf: directory.appendingPathComponent(name), encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
  }
  #endif

  /// Exists while the lid switch may be on.
  static var lidMarker: URL { directory.appendingPathComponent("lid-switch-on") }
  static func markLid() -> Bool {
    if FileManager.default.fileExists(atPath: lidMarker.path) { return true }
    try? makeDirectory()
    return FileManager.default.createFile(atPath: lidMarker.path, contents: Data())
  }
  static var keepGoingClosed: Bool {
    get { flag("keep-going-lid-closed") }
    set { setFlag("keep-going-lid-closed", newValue) }
  }
  static var lidWarned: Bool {
    get { flag("lid-warned") }
    set { setFlag("lid-warned", newValue) }
  }

  static var phoneControl: Bool {
    get { flag("phone-control") }
    set { setFlag("phone-control", newValue) }
  }
  static var stayAvailable: Bool {
    get { flag("stay-available") }
    set { setFlag("stay-available", newValue) }
  }
  private static func flag(_ name: String) -> Bool {
    FileManager.default.fileExists(atPath: directory.appendingPathComponent(name).path)
  }
  private static func setFlag(_ name: String, _ on: Bool) {
    let file = directory.appendingPathComponent(name)
    if on {
      try? makeDirectory()
      FileManager.default.createFile(atPath: file.path, contents: Data())
    } else {
      try? FileManager.default.removeItem(at: file)
    }
  }

  private static func makeDirectory() throws {
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
  }

  static func macId() throws -> String { try secret("mac-id", bytes: 16) }
  static func macToken() throws -> String { try secret("mac-token", bytes: 32) }

  private static func secret(_ name: String, bytes: Int) throws -> String {
    let file = directory.appendingPathComponent(name)
    if let existing = try? String(contentsOf: file, encoding: .utf8), existing.count == bytes * 2 { return existing }
    try makeDirectory()
    let value = Signer.randomHex(bytes: bytes)
    guard FileManager.default.createFile(atPath: file.path, contents: Data(value.utf8), attributes: [.posixPermissions: 0o600]) else {
      throw CocoaError(.fileWriteUnknown)
    }
    return value
  }
}

enum Mac {
  static var name: String { Host.current().localizedName ?? "Mac" }

  /// A battery or a UPS is not mains power.
  static func onAC() -> Bool {
    #if TEST_BUILD
    if let simulated = Settings.simulatedPower { return simulated.first == "ac" }
    #endif
    guard let snapshot = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
      let source = IOPSGetProvidingPowerSourceType(snapshot)?.takeUnretainedValue()
    else { return false }
    return source as String == kIOPMACPowerKey
  }

  static func charge() -> Charge {
    #if TEST_BUILD
    if let simulated = Settings.simulatedPower {
      return Charge(percent: simulated.dropFirst().first.flatMap { Int($0) }, secondsLeft: simulated.dropFirst(2).first.flatMap { Int($0) })
    }
    #endif
    guard let snapshot = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
      let sources = IOPSCopyPowerSourcesList(snapshot)?.takeRetainedValue() as? [CFTypeRef]
    else { return Charge() }
    let battery = sources.lazy.compactMap { IOPSGetPowerSourceDescription(snapshot, $0)?.takeUnretainedValue() as? [String: Any] }
      .first { $0[kIOPSTypeKey] as? String == kIOPSInternalBatteryType }
    guard let battery, let current = battery[kIOPSCurrentCapacityKey] as? Int, let full = battery[kIOPSMaxCapacityKey] as? Int, full > 0
    else { return Charge() }
    // Below zero means unknown or unlimited.
    let left = IOPSGetTimeRemainingEstimate()
    return Charge(percent: min(100, current * 100 / full), secondsLeft: left > 0 ? Int(left) : nil)
  }
}
