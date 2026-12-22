import SwiftUI

enum Stops {
  static let minutes = [15, 30, 60, 120, 240, 480, 720, 1440]
  static let labels = ["15m", "30m", "1h", "2h", "4h", "8h", "12h", "24h"]
  static let spoken = ["15 minutes", "30 minutes", "1 hour", "2 hours", "4 hours", "8 hours", "12 hours", "24 hours"]

  /// Where `minutes` sits on evenly spaced stops, from 0 (none left) to 1 (the last stop).
  static func fraction(_ value: Double) -> Double {
    var from = 0.0
    for (index, stop) in minutes.enumerated() {
      if value <= Double(stop) {
        return (Double(index) + max(0, value - from) / (Double(stop) - from)) / Double(minutes.count)
      }
      from = Double(stop)
    }
    return 1
  }

  /// The other way round, in whole steps a person would pick: 5 minutes, or 15 above 4 hours.
  static func minutes(at fraction: Double) -> Int {
    let place = min(max(fraction, 0), 1) * Double(minutes.count)
    let index = min(Int(place), minutes.count - 1)
    let from = index == 0 ? 0 : Double(minutes[index - 1])
    let value = from + (Double(minutes[index]) - from) * (place - Double(index))
    let step = value > 240 ? 15.0 : 5.0
    return Int((value / step).rounded() * step)
  }
}

/// A rope with one knot per stop and a ring that marks the current place on it.
struct RopeLine: View, Animatable {
  static let height: CGFloat = 62
  static let start: CGFloat = 22
  static let end: CGFloat = 26
  var fraction: Double
  var sag: Double
  /// Knots past this place are out of reach on battery.
  var limit = 1.0
  /// Where the charge should run out, when that is before the limit.
  var battery: Double?
  let theme: Theme

  var animatableData: AnimatablePair<Double, Double> {
    get { AnimatablePair(fraction, sag) }
    set { (fraction, sag) = (newValue.first, newValue.second) }
  }

  static func x(_ fraction: Double, width: CGFloat) -> CGFloat { start + (width - start - end) * fraction }

  var body: some View {
    Canvas { context, size in
      let rope: CGFloat = 10
      func y(_ x: CGFloat) -> CGFloat {
        let t = x / size.width
        return 30 + sag * 4 * t * (1 - t) - sag / 2
      }
      func line(to end: CGFloat) -> Path {
        Path { path in
          path.move(to: CGPoint(x: -10, y: y(-10)))
          for x in stride(from: CGFloat(-6), to: end, by: 4) { path.addLine(to: CGPoint(x: x, y: y(x))) }
          path.addLine(to: CGPoint(x: end, y: y(end)))
        }
      }
      func strands(to end: CGFloat) -> Path {
        Path { path in
          for x in stride(from: CGFloat(-4), to: end, by: rope * 0.75) {
            path.move(to: CGPoint(x: x - 2.6, y: y(x) + rope / 2))
            path.addLine(to: CGPoint(x: x + 2.6, y: y(x) - rope / 2))
          }
        }
      }
      let ringX = Self.x(fraction, width: size.width)
      let whole = line(to: size.width + 10), live = line(to: ringX)
      context.stroke(whole, with: .color(theme.outline), lineWidth: rope + 4)
      context.stroke(whole, with: .color(theme.ropeRest), lineWidth: rope)
      context.stroke(live, with: .color(theme.ropeLive), lineWidth: rope)
      if let battery {
        // The charge should be gone by here.
        context.drawLayer { spent in
          let from = Self.x(battery, width: size.width)
          spent.clip(to: Path(CGRect(x: from, y: 0, width: size.width - from + 10, height: size.height)))
          spent.stroke(whole, with: .color(theme.spentRest), lineWidth: rope)
          spent.stroke(live, with: .color(theme.spentLive), lineWidth: rope)
        }
      }
      context.stroke(strands(to: size.width + 10), with: .color(theme.strand), lineWidth: 1.4)
      if limit < 1 {
        let cut = Self.x(limit, width: size.width) + 10
        context.fill(Path(CGRect(x: cut, y: 0, width: size.width - cut, height: size.height)), with: .color(theme.field.opacity(0.6)))
      }
      for index in Stops.minutes.indices {
        let at = Double(index + 1) / Double(Stops.minutes.count)
        let x = Self.x(at, width: size.width), top = y(x) - 10
        let spent = battery.map { at > $0 } ?? false
        var context = context
        if at > limit + 0.001 { context.opacity = 0.4 }
        let knot = Path(roundedRect: CGRect(x: x - 6, y: top, width: 12, height: 20), cornerRadius: 5)
        context.fill(knot, with: .color(at <= fraction + 0.001 ? (spent ? theme.spentLive : theme.ropeLive) : (spent ? theme.spentRest : theme.ropeRest)))
        context.stroke(knot, with: .color(theme.outline), lineWidth: 2)
        context.stroke(Path { path in
          for offset in [CGFloat(9), 15] {
            path.move(to: CGPoint(x: x - 5, y: top + offset))
            path.addLine(to: CGPoint(x: x + 5, y: top + offset - 4))
          }
        }, with: .color(theme.strand), lineWidth: 1.5)
      }
      if let battery {
        let x = Self.x(battery, width: size.width)
        context.stroke(Path { $0.move(to: CGPoint(x: x, y: y(x) - 18)); $0.addLine(to: CGPoint(x: x, y: y(x) - 6)) },
                       with: .color(theme.text), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        var icon = context.resolve(Image(systemName: "battery.25"))
        icon.shading = .color(theme.text)
        context.draw(icon, in: CGRect(x: x - 10, y: y(x) - 30, width: 20, height: 10))
      }
      let ring = Path(ellipseIn: CGRect(x: ringX - 15, y: y(ringX) - 15, width: 30, height: 30))
      context.stroke(ring, with: .color(theme.outline), lineWidth: 8)
      context.stroke(ring, with: .color(theme.accent), lineWidth: 4)
    }
    .frame(height: Self.height)
    .accessibilityHidden(true)
  }
}

/// The menu bar glyph: a ring on a rope, light when idle and heavy while a session runs, with a dot while a phone is connected.
enum StatusIcon {
  static func image(held: Bool, phone: Bool = false) -> NSImage {
    let image = NSImage(size: NSSize(width: 24, height: 18), flipped: false) { _ in
      let context = NSGraphicsContext.current!
      func stroke(_ path: NSBezierPath, _ width: CGFloat, clear: Bool = false) {
        context.compositingOperation = clear ? .clear : .sourceOver
        path.lineWidth = width
        path.stroke()
      }
      NSColor.black.set()
      let rope = NSBezierPath()
      rope.move(to: NSPoint(x: 0.5, y: 9))
      rope.line(to: NSPoint(x: 23.5, y: 9))
      stroke(rope, held ? 4.5 : 3)
      for x in [CGFloat(9.2), 12, 14.8] {
        let strand = NSBezierPath()
        strand.move(to: NSPoint(x: x - 1.3, y: 6))
        strand.line(to: NSPoint(x: x + 1.3, y: 12))
        stroke(strand, 0.9, clear: true)
      }
      let ring = NSBezierPath(ovalIn: NSRect(x: 4.75, y: 1.75, width: 14.5, height: 14.5))
      stroke(ring, held ? 4.6 : 3.5, clear: true)
      stroke(ring, held ? 2.6 : 1.5)
      if phone {
        context.compositingOperation = .clear
        NSBezierPath(ovalIn: NSRect(x: 15.5, y: 9.5, width: 8.5, height: 8.5)).fill()
        context.compositingOperation = .sourceOver
        NSBezierPath(ovalIn: NSRect(x: 17, y: 11, width: 5.5, height: 5.5)).fill()
      }
      return true
    }
    image.isTemplate = true
    return image
  }
}
