import AppKit
import HoldCore
import IOKit
import IOKit.pwr_mgt

/// The kernel's own lid switch. The call number is in Apple's IOPMLibDefs.h, but what it does is not documented.
/// The setting is shared by the whole Mac, and stays on after the process that set it is gone.
private enum KernelLid {
  static func setSleepDisabled(_ disabled: Bool) -> Bool {
    #if TEST_BUILD
    if let fake = ProcessInfo.processInfo.environment["HOLDFAST_FAKE_LID"] {
      let line = "\(disabled ? 1 : 0) \(getpid()) \(Int(Date().timeIntervalSince1970))\n"
      guard let file = fopen(fake, "a") else { return false }
      defer { fclose(file) }
      return fputs(line, file) >= 0
    }
    #endif
    let root = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("IOPMrootDomain"))
    guard root != 0 else { return false }
    defer { IOObjectRelease(root) }
    var port: io_connect_t = 0
    guard IOServiceOpen(root, mach_task_self_, 0, &port) == kIOReturnSuccess else { return false }
    defer { IOServiceClose(port) }
    var value: UInt64 = disabled ? 1 : 0
    return IOConnectCallScalarMethod(port, UInt32(kPMSetClamshellSleepState), &value, 1, nil, nil) == kIOReturnSuccess
  }
}

/// Runs as its own process, so the lid works normally again however the app ends. It holds the switch only while the
/// app keeps writing to it, and never past the end of the session.
enum LidGuard {
  static let argument = "--lid-guard"
  private static let silence = 20.0

  static func run() -> Never {
    var last = uptime(), deadline = last + silence, text = ""
    func finish() -> Never {
      _ = KernelLid.setSleepDisabled(false)
      exit(0)
    }
    var signals: [DispatchSourceSignal] = []
    for number in [SIGTERM, SIGINT, SIGHUP] {
      signal(number, SIG_IGN)
      let source = DispatchSource.makeSignalSource(signal: number, queue: .main)
      source.setEventHandler { finish() }
      source.resume()
      signals.append(source)
    }
    signal(SIGPIPE, SIG_IGN)
    let input = DispatchSource.makeReadSource(fileDescriptor: STDIN_FILENO, queue: .main)
    input.setEventHandler {
      var bytes = [UInt8](repeating: 0, count: 256)
      let count = read(STDIN_FILENO, &bytes, bytes.count)
      guard count > 0 else { finish() }
      text += String(decoding: bytes[..<count], as: UTF8.self)
      guard let end = text.lastIndex(of: "\n") else { return }
      let latest = text[..<end].split(separator: "\n").last.flatMap { Double($0) }
      text = String(text[text.index(after: end)...])
      guard let latest else { return }
      last = uptime()
      deadline = last + latest
      if KernelLid.setSleepDisabled(true) { _ = write(STDOUT_FILENO, "ok\n", 3) }
    }
    input.resume()
    let timer = DispatchSource.makeTimerSource(queue: .main)
    timer.schedule(deadline: .now() + 1, repeating: 1)
    timer.setEventHandler { if uptime() > min(deadline, last + silence) { finish() } }
    timer.resume()
    withExtendedLifetime((signals, input, timer)) { dispatchMain() }
  }

  /// Keeps counting while the Mac sleeps, and ignores changes to the clock.
  private static func uptime() -> Double { Double(clock_gettime_nsec_np(CLOCK_MONOTONIC)) / 1_000_000_000 }

  /// After a crash that took the guard with it, the switch may still be on.
  static func restoreAfterCrash() {
    guard FileManager.default.fileExists(atPath: Settings.lidMarker.path) else { return }
    if KernelLid.setSleepDisabled(false) { try? FileManager.default.removeItem(at: Settings.lidMarker) }
  }
}

/// The app's side: starts the guard, feeds it, and starts another if it dies.
final class GuardedLid: LidSwitch {
  private var process: Process?
  private var input: FileHandle?
  private var heard = Date.distantPast
  private var activity: NSObjectProtocol?

  var accepted: Bool { process?.isRunning == true && Date().timeIntervalSince(heard) < 5 }

  func keep(seconds: Int) {
    if process?.isRunning != true { start() }
    guard let input else { return }
    let line = "\(max(1, seconds))\n"
    _ = line.withCString { write(input.fileDescriptor, $0, strlen($0)) }
  }

  func allow() {
    try? input?.close()
    input = nil
    process = nil
    heard = .distantPast
    activity.map(ProcessInfo.processInfo.endActivity)
    activity = nil
    try? FileManager.default.removeItem(at: Settings.lidMarker)
  }

  private func start() {
    guard let program = Bundle.main.executableURL else { return }
    signal(SIGPIPE, SIG_IGN)
    // Written first, so a crash at any later moment is cleaned up on the next launch.
    guard (try? Settings.markLid()) != nil else { return }
    let process = Process(), to = Pipe(), from = Pipe()
    process.executableURL = program
    process.arguments = [LidGuard.argument]
    process.standardInput = to
    process.standardOutput = from
    // Without this the guard would hold a copy of its own input and never see the app go.
    _ = fcntl(to.fileHandleForWriting.fileDescriptor, F_SETFD, FD_CLOEXEC)
    from.fileHandleForReading.readabilityHandler = { [weak self, weak process] handle in
      let data = handle.availableData
      if data.isEmpty { return handle.readabilityHandler = nil }
      DispatchQueue.main.async { if let self, let process, process === self.process { self.heard = Date() } }
    }
    guard (try? process.run()) != nil else { return }
    self.process = process
    input = to.fileHandleForWriting
    // The one-second beat must not be slowed down while the popover is closed.
    if activity == nil {
      activity = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Keeping going with the lid closed")
    }
  }
}

extension Mac {
  static func lidConditions(onAC: Bool, percent: Int?) -> LidConditions {
    LidConditions(closed: lidClosed(), onAC: onAC, percent: percent, hot: hot())
  }

  /// Nil on a Mac without a lid.
  private static func lidClosed() -> Bool? {
    #if TEST_BUILD
    if let simulated = Settings.simulated("lid") { return simulated == "none" ? nil : simulated == "closed" }
    #endif
    let root = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("IOPMrootDomain"))
    guard root != 0 else { return nil }
    defer { IOObjectRelease(root) }
    return IORegistryEntryCreateCFProperty(root, kAppleClamshellStateKey as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue() as? Bool
  }

  private static func hot() -> Bool {
    #if TEST_BUILD
    if let simulated = Settings.simulated("thermal") { return simulated == "serious" }
    #endif
    return ProcessInfo.processInfo.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue
  }

  /// macOS leaves the built-in screen lit when a closed Mac stays awake. With another screen in use, it is left alone.
  static func darkenBuiltInScreen() {
    #if TEST_BUILD
    if let fake = ProcessInfo.processInfo.environment["HOLDFAST_FAKE_LID"] {
      try? "off\n".write(toFile: fake + ".screen", atomically: true, encoding: .utf8)
      return
    }
    #endif
    var ids = [CGDirectDisplayID](repeating: 0, count: 16), count: UInt32 = 0
    guard CGGetOnlineDisplayList(16, &ids, &count) == .success, ids.prefix(Int(count)).allSatisfy({ CGDisplayIsBuiltin($0) != 0 }) else { return }
    _ = try? Process.run(URL(fileURLWithPath: "/usr/bin/pmset"), arguments: ["displaysleepnow"])
  }
}
