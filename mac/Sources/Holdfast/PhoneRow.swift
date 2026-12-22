import HoldCore
import SwiftUI

extension Phone {
  /// The words that say how things stand; the mark beside them only repeats it.
  func detail(_ model: Model) -> String {
    if presence == .connected { return "Connected now" }
    var seen = "Paired, not seen yet"
    if case .quiet(let since?) = presence { seen = "Last seen \(Clock.ago(since))" }
    if !model.unlocked { return "Locked. \(seen)" }
    if !model.phoneControl { return "Phone control is off" }
    return seen
  }
}

extension Model {
  var anyPhoneConnected: Bool { phones.contains { $0.presence == .connected } }
}

/// One paired phone: who it is, whether it is there now, and a way to remove it.
struct PhoneRow: View {
  let phone: Phone
  let detail: String
  let theme: Theme
  let remove: () -> Void
  @State private var asking = false

  private var here: Bool { phone.presence == .connected }

  var body: some View {
    HStack(spacing: 10) {
      Image(systemName: "iphone")
        .font(.system(size: 20))
        .frame(width: 24, height: 28)
        .opacity(here ? 1 : 0.55)
        .overlay(alignment: .bottomTrailing) {
          Circle().fill(here ? theme.live : theme.sheet)
            .overlay(Circle().strokeBorder(here ? theme.sheet : theme.muted, lineWidth: 1.5))
            .frame(width: 11, height: 11)
        }
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(asking ? "Remove?" : phone.device.name).font(.system(size: 13, weight: .semibold)).lineLimit(1)
        Text(asking ? "\(phone.device.name) will need a new code" : detail)
          .font(.system(size: 11, weight: here && !asking ? .semibold : .regular))
          .foregroundStyle(here && !asking ? theme.text : theme.muted).lineLimit(2)
          .fixedSize(horizontal: false, vertical: true)
      }
      .accessibilityElement(children: .combine)
      Spacer(minLength: 0)
      if asking {
        Button("Keep") { asking = false }.buttonStyle(BlockButton(theme: theme)).fixedSize()
        Button("Remove", action: remove).buttonStyle(BlockButton(theme: theme, kind: .solid)).fixedSize()
      } else {
        Button { asking = true } label: {
          Image(systemName: "xmark").font(.system(size: 11, weight: .semibold)).frame(width: 28, height: 28).contentShape(Rectangle())
        }
        .buttonStyle(.plain).foregroundStyle(theme.muted)
        .help("Remove \(phone.device.name)")
        .accessibilityLabel("Remove \(phone.device.name)")
      }
    }
  }
}
