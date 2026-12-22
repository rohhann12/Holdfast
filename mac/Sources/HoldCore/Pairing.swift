import Foundation

public struct PairedDevice: Codable, Equatable, Identifiable {
  public let id: String
  public let name: String
  public let key: String
}

/// Paired phones, kept in one owner-only JSON file. When each was last heard from sits in a second file, so the
/// frequent writes never touch the pairing keys.
public final class DeviceStore {
  public static let limit = 8
  private let file: URL
  private let seenFile: URL
  private var seen: [String: Date]
  private var saved: [String: Date]
  public private(set) var devices: [PairedDevice]

  public init(file: URL) throws {
    self.file = file
    seenFile = file.deletingLastPathComponent().appendingPathComponent("last-seen.json")
    seen = (try? JSONDecoder().decode([String: Date].self, from: Data(contentsOf: seenFile))) ?? [:]
    saved = seen
    if FileManager.default.fileExists(atPath: file.path) {
      devices = try JSONDecoder().decode([PairedDevice].self, from: Data(contentsOf: file))
    } else {
      devices = []
    }
  }

  public func lastSeen(_ id: String) -> Date? { seen[id] }

  /// Notes a signed request. Written at most once a minute per phone, and losing it costs nothing but the time shown.
  public func saw(_ id: String, at date: Date) {
    seen[id] = date
    if let last = saved[id], (0..<60).contains(date.timeIntervalSince(last)) { return }
    saveSeen()
  }

  private func saveSeen() {
    guard let data = try? JSONEncoder().encode(seen) else { return }
    if (try? write(data, to: seenFile)) != nil { saved = seen }
  }

  public func device(_ id: String) -> PairedDevice? { devices.first { $0.id == id } }

  public func add(_ device: PairedDevice) throws {
    try save(devices.filter { $0.id != device.id } + [device])
  }

  public func remove(_ id: String) throws {
    try save(devices.filter { $0.id != id })
    seen[id] = nil
    saveSeen()
  }

  private func save(_ next: [PairedDevice]) throws {
    try write(JSONEncoder().encode(next), to: file)
    devices = next
  }

  private func write(_ data: Data, to file: URL) throws {
    let directory = file.deletingLastPathComponent()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let staged = directory.appendingPathComponent(file.lastPathComponent + ".new")
    guard FileManager.default.createFile(atPath: staged.path, contents: data, attributes: [.posixPermissions: 0o600]),
      rename(staged.path, file.path) == 0
    else { throw CocoaError(.fileWriteUnknown) }
  }
}

/// One open invitation: the QR carries `secret`, the person types `code`.
public struct PairingWindow: Equatable {
  public static let lifetime: TimeInterval = 120
  public static let attempts = 5
  public let secret: String
  public let code: String
  public let expires: Date
  public var attemptsLeft = PairingWindow.attempts
  /// The phone that typed the right code and waits for a click on this Mac.
  public var phone: Phone?
  public var decision = Decision.waiting

  public struct Phone: Equatable {
    public let id: String
    public let name: String
  }
  public enum Decision { case waiting, allowed, denied }

  public init(now: Date) {
    secret = Signer.randomHex(bytes: 16)
    code = String(format: "%04d", Int.random(in: 0...9999))
    expires = now.addingTimeInterval(PairingWindow.lifetime)
  }
}

public struct QRPayload: Codable, Equatable {
  public var holdfast = 2
  public let relay: String
  public let id: String
  public let name: String
  public let secret: String

  public init(relay: String, id: String, name: String, secret: String) {
    self.relay = relay
    self.id = id
    self.name = name
    self.secret = secret
  }
}
