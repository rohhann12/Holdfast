import Foundation

public protocol PowerBackend: AnyObject {
  /// Replaces what is held. If it throws, the previous hold is still in place.
  func acquire(seconds: Int, keepDisplayOn: Bool) throws
  func release()
}

public struct HoldStatus: Codable, Equatable {
  public let held: Bool
  public let remainingSeconds: Int
  public let keepDisplayOn: Bool
  public let onAC: Bool
  /// The most time a session may have left on the current power source.
  public let maxSeconds: Int
  /// Unplugging shortened this session.
  public let cutByBattery: Bool
  public let batteryPercent: Int?
  /// About how long the charge should last. Nil on mains power and while macOS has no estimate.
  public let batterySeconds: Int?
}

public enum HoldError: Error { case invalidMinutes, notHeld, assertionFailed(Int32) }

public final class HoldManager {
  public static let minuteRange = 1...1440
  public static let batterySeconds = 8 * 3600
  public static let acSeconds = 24 * 3600
  /// The least a session can be shortened to; ending is a separate action.
  public static let shortest = 300
  private let backend: PowerBackend
  private let onAC: () -> Bool
  private let charge: () -> Charge
  private let now: () -> Date
  private var expiry: Date?
  private var display = false
  /// A closed built-in screen has nothing to show, whatever the session asked for.
  private var screenClosed = false
  private var cut = false
  private var runsOut = RunsOut()

  public init(backend: PowerBackend, onAC: @escaping () -> Bool, charge: @escaping () -> Charge = { Charge() },
              now: @escaping () -> Date = Date.init) {
    self.backend = backend
    self.onAC = onAC
    self.charge = charge
    self.now = now
  }

  /// Longer times than the power source allows are capped, not refused.
  public func hold(minutes: Int, keepDisplayOn: Bool) throws {
    guard Self.minuteRange.contains(minutes) else { throw HoldError.invalidMinutes }
    try start(seconds: minutes * 60, keepDisplayOn: keepDisplayOn)
  }

  public func extend(minutes: Int) throws {
    guard Self.minuteRange.contains(minutes) else { throw HoldError.invalidMinutes }
    let current = status()
    guard current.held else { throw HoldError.notHeld }
    try start(seconds: current.remainingSeconds + minutes * 60, keepDisplayOn: current.keepDisplayOn)
  }

  /// Moves the end of the running session, earlier or later.
  public func setRemaining(seconds: Int) throws {
    guard (1...Self.acSeconds).contains(seconds) else { throw HoldError.invalidMinutes }
    let current = status()
    guard current.held else { throw HoldError.notHeld }
    try start(seconds: max(Self.shortest, seconds), keepDisplayOn: current.keepDisplayOn)
  }

  private func start(seconds: Int, keepDisplayOn: Bool) throws {
    let seconds = min(seconds, onAC() ? Self.acSeconds : Self.batterySeconds)
    try backend.acquire(seconds: seconds, keepDisplayOn: keepDisplayOn && !screenClosed)
    expiry = now().addingTimeInterval(Double(seconds))
    display = keepDisplayOn
    cut = false
  }

  public func setScreenClosed(_ closed: Bool) {
    guard closed != screenClosed else { return }
    screenClosed = closed
    guard display, let left = expiry?.timeIntervalSince(now()), left > 0 else { return }
    try? backend.acquire(seconds: Int(left.rounded(.up)), keepDisplayOn: !closed)
  }

  public func release() {
    guard expiry != nil else { return }
    backend.release()
    expiry = nil
    display = false
    cut = false
  }

  /// Also where time runs out and where unplugging cuts a long session, so call it regularly.
  public func status() -> HoldStatus {
    if let end = expiry, end <= now() { release() }
    let plugged = onAC()
    // One second of slack: a session capped on battery a moment ago is not a cut.
    if !plugged, let end = expiry, end.timeIntervalSince(now()) > Double(Self.batterySeconds) + 1,
      (try? start(seconds: Self.batterySeconds, keepDisplayOn: display)) != nil {
      cut = true
    }
    let left = expiry.map { Int($0.timeIntervalSince(now()).rounded(.up)) } ?? 0
    let charge = charge()
    return HoldStatus(held: expiry != nil, remainingSeconds: left, keepDisplayOn: display, onAC: plugged,
                      maxSeconds: plugged ? Self.acSeconds : Self.batterySeconds, cutByBattery: cut,
                      batteryPercent: charge.percent, batterySeconds: runsOut.seconds(plugged ? nil : charge.secondsLeft, now: now()))
  }
}
