#if TEST_BUILD
import Foundation

/// TEST ONLY. A stand-in for a future remote-control unlock: no price, payment or purchase exists,
/// and nothing here is tamper-proof. Local timed sessions never consult it.
public struct TestEntitlement: Codable, Equatable {
  public private(set) var unlocked = false
  /// Whether "Restore" has anything to bring back.
  public private(set) var restorable = false

  public init() {}

  public mutating func unlock() {
    unlocked = true
    restorable = true
  }
  public mutating func restore() { if restorable { unlocked = true } }
  public mutating func lock() { unlocked = false }
}
#endif
