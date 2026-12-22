import SwiftUI

/// Same palette and display face as the phone app.
struct Theme {
  var field, sheet, row, text, muted, outline, accent, onAccent, solid, onSolid, ropeLive, ropeRest, strand, danger, live, switchOn, spentLive, spentRest: Color

  static func current(held: Bool, dark: Bool) -> Theme {
    let ink = Color(hex: 0x10262E), oilskin = Color(hex: 0xFFC21A)
    var theme = dark
      ? Theme(field: Color(hex: 0x0C2028), sheet: Color(hex: 0x132D37), row: Color(hex: 0x1A3742), text: Color(hex: 0xEAF2F4),
              muted: Color(hex: 0xA5BAC1), outline: Color(hex: 0xEAF2F4), accent: oilskin, onAccent: ink, solid: Color(hex: 0xEAF2F4),
              onSolid: ink, ropeLive: oilskin, ropeRest: Color(hex: 0x5F7A84), strand: Color(hex: 0x0C2028), danger: Color(hex: 0xFF9A8C), live: Color(hex: 0x5BD08B), switchOn: Color(hex: 0x16404D), spentLive: Color(hex: 0xFF7D6B), spentRest: Color(hex: 0x7C4B48))
      : Theme(field: Color(hex: 0xD5E2E5), sheet: Color(hex: 0xEDF2F3), row: .white, text: ink,
              muted: Color(hex: 0x3F555D), outline: ink, accent: oilskin, onAccent: ink, solid: ink,
              onSolid: .white, ropeLive: oilskin, ropeRest: .white, strand: ink, danger: Color(hex: 0xA3241B), live: Color(hex: 0x14804A), switchOn: ink, spentLive: Color(hex: 0xC93A2B), spentRest: Color(hex: 0xF0B4AA))
    if held && dark {
      theme.field = Color(hex: 0x16404D)
      theme.switchOn = Color(hex: 0x0C2028)
    }
    if held && !dark {
      theme.field = oilskin
      theme.sheet = Color(hex: 0xFFD75E)
      theme.muted = Color(hex: 0x3B3818)
      theme.ropeLive = .white
      theme.ropeRest = Color(hex: 0xE0A200)
      theme.danger = Color(hex: 0x7E1710)
      theme.spentLive = Color(hex: 0xB3261A)
      theme.spentRest = Color(hex: 0xE27A4F)
    }
    return theme
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
  }
}

extension Font {
  static func display(_ size: CGFloat) -> Font { .custom("SofiaSansExtraCondensed-ExtraBold", fixedSize: size) }
}

struct BlockButton: ButtonStyle {
  enum Kind { case plain, accent, solid }
  let theme: Theme
  var kind = Kind.plain
  var wide = false
  @Environment(\.isEnabled) private var enabled

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.system(size: 13, weight: .semibold))
      .lineLimit(1)
      .foregroundStyle(kind == .solid ? theme.onSolid : kind == .accent ? theme.onAccent : theme.text)
      .padding(.horizontal, 12)
      .frame(maxWidth: wide ? .infinity : nil, minHeight: wide ? 36 : 28)
      .background(kind == .solid ? theme.solid : kind == .accent ? theme.accent : theme.row, in: RoundedRectangle(cornerRadius: 8))
      .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(theme.outline, lineWidth: 1.5))
      .contentShape(Rectangle())
      .opacity(!enabled ? 0.4 : configuration.isPressed ? 0.7 : 1)
  }
}

/// The phone app's switch: a dark track with a yellow knob when on, a hollow ring when off, and the word beside it.
struct RingSwitch: ToggleStyle {
  let theme: Theme
  let light: Bool
  @Environment(\.accessibilityReduceMotion) private var still

  func makeBody(configuration: Configuration) -> some View {
    let on = configuration.isOn
    return Button { configuration.isOn.toggle() } label: {
      HStack(spacing: 8) {
        configuration.label
        Text(on ? "On" : "Off").font(.system(size: 12, weight: .semibold)).foregroundStyle(theme.text)
        Capsule().fill(on ? theme.switchOn : .clear)
          .overlay(Capsule().strokeBorder(theme.outline, lineWidth: 1.5))
          .overlay(alignment: on ? .trailing : .leading) {
            Circle().fill(on ? theme.accent : light ? .white : .clear)
              .overlay(Circle().strokeBorder(on ? .clear : theme.outline, lineWidth: 1.5))
              .frame(width: 12, height: 12).padding(4)
          }
          .frame(width: 36, height: 20)
          .animation(still ? nil : .easeOut(duration: 0.15), value: on)
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityRepresentation { Toggle(isOn: configuration.$isOn) { configuration.label } }
  }
}

/// Fixed-width cells keep the figures still while they count.
struct TimerText: View {
  let text: String
  let size: CGFloat

  var body: some View {
    HStack(spacing: 0) {
      ForEach(Array(text.enumerated()), id: \.offset) { _, glyph in
        Text(String(glyph)).font(.display(size)).fixedSize()
          .frame(width: size * (glyph == ":" ? 0.21 : 0.41), height: size * 0.8)
      }
    }
  }
}

enum Clock {
  static func countdown(_ seconds: Int) -> String {
    seconds >= 3600
      ? String(format: "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
      : String(format: "%d:%02d", seconds / 60, seconds % 60)
  }

  /// "42m" or "1h 29m", rounded up so a running session never reads 0.
  static func short(_ seconds: Int) -> String {
    let minutes = (seconds + 59) / 60
    if minutes < 60 { return "\(minutes)m" }
    return minutes % 60 == 0 ? "\(minutes / 60)h" : "\(minutes / 60)h \(minutes % 60)m"
  }

  static func ago(_ date: Date) -> String {
    let minutes = Int(Date().timeIntervalSince(date) / 60)
    if minutes < 1 { return "just now" }
    if minutes < 60 { return "\(minutes) min ago" }
    let time = date.formatted(date: .omitted, time: .shortened)
    if Calendar.current.isDateInToday(date) { return "at \(time)" }
    if Calendar.current.isDateInYesterday(date) { return "yesterday at \(time)" }
    return "on " + date.formatted(.dateTime.day().month(.abbreviated))
  }

  /// Past 12 hours the same clock time comes round again, so it says which day.
  static func until(_ seconds: Int) -> String {
    let end = Date().addingTimeInterval(Double(seconds))
    let time = end.formatted(date: .omitted, time: .shortened)
    return seconds >= 12 * 3600 && !Calendar.current.isDateInToday(end) ? time + " tomorrow" : time
  }
}
