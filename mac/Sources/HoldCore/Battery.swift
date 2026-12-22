import Foundation

/// The charge as macOS reports it. `secondsLeft` is nil while plugged in and until macOS has an estimate.
public struct Charge: Equatable {
  public let percent: Int?
  public let secondsLeft: Int?

  public init(percent: Int? = nil, secondsLeft: Int? = nil) {
    self.percent = percent
    self.secondsLeft = secondsLeft
  }
}

/// Turns macOS's jumpy estimate into a time that holds still: averaged over a few minutes, rounded to 5 minutes, and
/// moved only when the average has clearly left it.
struct RunsOut {
  private var average: Date?
  private var shown: Date?
  private var last = Date.distantPast

  mutating func seconds(_ raw: Int?, now: Date) -> Int? {
    guard let raw, raw > 0 else {
      (average, shown) = (nil, nil)
      return nil
    }
    let target = now.addingTimeInterval(Double(raw))
    let weight = average == nil ? 1 : 1 - exp(-max(0, now.timeIntervalSince(last)) / 120)
    let mean = (average ?? target).addingTimeInterval(target.timeIntervalSince(average ?? target) * weight)
    (average, last) = (mean, now)
    if shown.map({ abs(mean.timeIntervalSince($0)) >= 240 || $0 <= now }) ?? true {
      let step = 300.0, rounded = (mean.timeIntervalSince1970 / step).rounded() * step
      shown = Date(timeIntervalSince1970: rounded > now.timeIntervalSince1970 ? rounded : rounded + step)
    }
    return shown.map { Int($0.timeIntervalSince(now).rounded(.up)) }
  }
}
