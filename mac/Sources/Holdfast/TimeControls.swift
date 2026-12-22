import SwiftUI

/// Takes time off a running session or adds to it. The phone app uses the same layout.
struct TimeControls: View {
  @ObservedObject var model: Model
  let theme: Theme

  private var canTakeOff: Bool { model.status.remainingSeconds >= 20 * 60 }
  private var canAdd: Bool { model.status.remainingSeconds <= model.status.maxSeconds - 60 }

  var body: some View {
    HStack(spacing: 12) {
      Button("−15m") { model.shorten(minutes: 15) }
        .keyboardShortcut(.leftArrow, modifiers: [])
        .accessibilityLabel("Take off 15 minutes")
        .buttonStyle(TimeSegment(theme: theme, ink: theme.text))
        .modifier(TimeBar(theme: theme))
        .disabled(!canTakeOff)
      HStack(spacing: 0) {
        add(15, "+15m", spoken: "Add 15 minutes").keyboardShortcut(.rightArrow, modifiers: [])
        add(30, "+30m", spoken: "Add 30 minutes")
        add(60, "+1h", spoken: "Add 1 hour")
      }
      .buttonStyle(TimeSegment(theme: theme, ink: theme.onAccent))
      .modifier(TimeBar(theme: theme, fill: theme.ropeLive, segments: 3))
      .disabled(!canAdd)
    }
  }

  private func add(_ minutes: Int, _ label: String, spoken: String) -> some View {
    Button(label) { model.extend(minutes: minutes) }.accessibilityLabel(spoken)
  }
}

/// One label in a bar. Only the pressed one turns solid.
private struct TimeSegment: ButtonStyle {
  static let width: CGFloat = 71
  let theme: Theme
  let ink: Color
  @Environment(\.isEnabled) private var enabled

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.display(22))
      .lineLimit(1)
      .foregroundStyle(!enabled ? theme.text.opacity(0.4) : configuration.isPressed ? theme.onSolid : ink)
      .frame(width: Self.width, height: 36)
      .background(enabled && configuration.isPressed ? theme.solid : .clear)
      .contentShape(Rectangle())
  }
}

/// The outline shared by the segments inside it, with a divider between each.
private struct TimeBar: ViewModifier {
  let theme: Theme
  var fill = Color.clear
  var segments = 1
  @Environment(\.isEnabled) private var enabled

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: 8)
    content
      .background(enabled ? fill : .clear)
      .clipShape(shape)
      .overlay {
        ZStack(alignment: .leading) {
          shape.strokeBorder(theme.outline, lineWidth: 1.5)
          ForEach(1..<segments, id: \.self) { index in
            theme.outline.frame(width: 1).offset(x: TimeSegment.width * CGFloat(index) - 0.5)
          }
        }
        .opacity(enabled ? 1 : 0.4)
        .allowsHitTesting(false)
      }
  }
}
