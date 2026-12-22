import Foundation

/// What the Mac can honestly say about a paired phone.
public enum Presence: Equatable {
  case connected
  /// Paired, but quiet. Nil when the phone has not been heard from since times were first kept.
  case quiet(since: Date?)

  /// An open phone app asks for the status every 10 seconds, so this allows a skipped and a slow one.
  public static let window: TimeInterval = 30

  /// `reachable` is false when the relay is down or phone control is off or locked.
  public static func of(lastSeen: Date?, reachable: Bool, now: Date) -> Presence {
    guard reachable, let lastSeen, (0...window).contains(now.timeIntervalSince(lastSeen)) else { return .quiet(since: lastSeen) }
    return .connected
  }
}
