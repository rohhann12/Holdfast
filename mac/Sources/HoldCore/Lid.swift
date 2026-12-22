import Foundation

/// What decides whether a closed Mac may keep running.
public struct LidConditions: Equatable {
  /// Nil on a Mac without a lid.
  public var closed: Bool?
  public var onAC: Bool
  public var percent: Int?
  public var hot: Bool

  public init(closed: Bool?, onAC: Bool, percent: Int?, hot: Bool) {
    self.closed = closed
    self.onAC = onAC
    self.percent = percent
    self.hot = hot
  }
}

public enum LidMode: String {
  /// Never turned on at this Mac, so the warning has not been read.
  case setup
  case off
  /// On, and waiting for a session.
  case ready
  /// Asked, and waiting a moment for macOS to accept.
  case starting
  /// macOS has accepted the request within the last few seconds.
  case active
  /// It ended early. Closing the lid sleeps the Mac.
  case stopped
}

public enum LidStop: String { case battery, heat, slept, refused }

public struct LidReport: Equatable {
  public let closed: Bool
  public let mode: LidMode
  public let stop: LidStop?
}

/// Asks macOS not to sleep when the lid closes. `keep` is repeated every second and lapses by itself without it.
public protocol LidSwitch: AnyObject {
  func keep(seconds: Int)
  func allow()
  /// The last request was accepted a moment ago.
  var accepted: Bool { get }
}

/// Lets a session outlast a closed lid. It never outlives the session, and ends early on a low battery or heat.
public final class LidProtection {
  public static let lowestPercent = 10
  /// How long macOS gets to accept a request before the person is told it did not work.
  static let patience: TimeInterval = 10
  private let control: LidSwitch
  private let conditions: () -> LidConditions
  private let now: () -> Date
  private var held = false
  private var asked: Date?
  private var updated = Date.distantPast
  private var stop: LidStop?
  public private(set) var wanted: Bool
  public private(set) var warned: Bool

  public init(control: LidSwitch, wanted: Bool, warned: Bool, conditions: @escaping () -> LidConditions,
              now: @escaping () -> Date = Date.init) {
    self.control = control
    self.wanted = wanted && warned
    self.warned = warned
    self.conditions = conditions
    self.now = now
  }

  /// The person read the warning at this Mac and turned it on.
  public func acceptWarning() {
    warned = true
    set(true)
  }

  /// Turning it on again also clears an earlier stop.
  public func set(_ on: Bool) {
    wanted = on && warned
    stop = nil
    if !wanted { letGo() }
  }

  /// Call every second with the session as it stands, and right after the session changes.
  public func update(held: Bool, remainingSeconds: Int) {
    if held && !self.held { stop = nil }
    self.held = held
    let state = conditions()
    guard held, wanted, stop == nil, state.closed != nil else { return letGo() }
    if !state.onAC, let percent = state.percent, percent <= Self.lowestPercent { return end(.battery) }
    if state.hot { return end(.heat) }
    // After a sleep or a stall the guard has let go by itself, so the wait starts again.
    let stalled = now().timeIntervalSince(updated) > Self.patience / 2
    updated = now()
    let since = stalled ? now() : asked ?? now()
    asked = since
    control.keep(seconds: remainingSeconds)
    if !control.accepted && now().timeIntervalSince(since) > Self.patience { end(.refused) }
    if control.accepted { asked = now() }
  }

  /// The Mac is about to sleep. With the lid closed and protection on, that was not supposed to happen.
  public func willSleep() {
    if active && conditions().closed == true { end(.slept) }
  }

  public var active: Bool { asked != nil && stop == nil && control.accepted }

  public var report: LidReport? {
    guard let closed = conditions().closed else { return nil }
    let mode: LidMode = !warned ? .setup : stop != nil ? .stopped : !wanted ? .off : active ? .active : held ? .starting : .ready
    return LidReport(closed: closed, mode: mode, stop: stop)
  }

  /// The reason is kept first: with the lid closed, letting go puts the Mac to sleep at once.
  private func end(_ reason: LidStop) {
    stop = reason
    letGo()
  }

  private func letGo() {
    guard asked != nil else { return }
    asked = nil
    control.allow()
  }
}
