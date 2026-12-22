import HoldCore
import SwiftUI

/// Settings as a page of the popover. It scrolls once it is taller than the screen allows.
struct SettingsPage: View {
  @ObservedObject var model: Model
  let theme: Theme
  let light: Bool
  @State private var advanced = false
  @State private var contentHeight: CGFloat = 300
  @FocusState private var typing: Field?
  @AccessibilityFocusState private var onTitle: Bool

  private enum Field { case relay, web }

  var body: some View {
    VStack(spacing: 0) {
      header
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          section { login }
          if Self.offersPhone(model) {
            section("Phone") { phone }
            section("Account") { account }
          }
          #if TEST_BUILD
          section { addresses }
          #endif
          if let problem = model.problem { note(problem, color: theme.danger).padding(.horizontal, 20).padding(.vertical, 12) }
        }
        .background(GeometryReader { box in Color.clear.preference(key: ContentHeight.self, value: box.size.height) })
      }
      .frame(height: min(contentHeight, Self.tallest))
      .onPreferenceChange(ContentHeight.self) { contentHeight = $0 }
      .background(theme.sheet)
    }
    .onChange(of: typing) { model.typing = $0 != nil }
    .onAppear { onTitle = true }
    .onDisappear { model.typing = false }
  }

  private static var tallest: CGFloat { max(240, min(620, (NSScreen.main?.visibleFrame.height ?? 800) - 110)) }

  private var header: some View {
    HStack(spacing: 10) {
      Button { model.showingSettings = false } label: {
        Label("Back", systemImage: "chevron.left").labelStyle(.titleAndIcon)
      }
      .buttonStyle(BlockButton(theme: theme)).fixedSize()
      .keyboardShortcut(.cancelAction)
      Text("Settings").font(.display(34)).lineLimit(1)
        .accessibilityAddTraits(.isHeader)
        .accessibilityFocused($onTitle)
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 20)
    .padding(.top, 16)
    .padding(.bottom, 12)
    .overlay(alignment: .bottom) { theme.outline.frame(height: 1.5) }
  }

  @ViewBuilder private var login: some View {
    toggle("Open at login", isOn: Binding(get: { model.launchAtLogin == .enabled }, set: { _ in model.toggleLaunchAtLogin() }))
    if model.launchAtLogin == .requiresApproval {
      note("Approve Holdfast in System Settings > General > Login Items.")
    }
  }

  @ViewBuilder private var phone: some View {
    toggle("Phone control", isOn: Binding(get: { model.phoneControl }, set: model.setPhoneControl)).disabled(!model.unlocked)
    value("Connection", model.unlocked ? model.relayState : "Locked")
    ForEach(model.phones) { phone in
      PhoneRow(phone: phone, detail: phone.detail(model), theme: theme) { model.remove(phone.device) }
    }
    if model.unlocked && model.canPair {
      Button(model.phones.isEmpty ? "Pair phone" : "Pair another phone") { model.pair() }.buttonStyle(BlockButton(theme: theme, wide: true))
    }
  }

  @ViewBuilder private var account: some View {
    if model.account == nil {
      #if TEST_BUILD
      value("Plan", model.unlocked ? "Pro (test)" : "Free (test)")
      button(model.unlocked ? "Lock again (test)" : "Unlock (test)") {
        model.changeEntitlement { if model.unlocked { $0.lock() } else { $0.unlock() } }
      }
      #endif
    } else if let code = model.userCode {
      value("Approve in your browser if it shows", code)
      button("Cancel sign-in", model.cancelSignIn)
    } else if let email = model.email {
      value("Signed in", email)
      value("Plan", model.unlocked ? "Pro" : "Free")
      HStack(spacing: 8) {
        button("Restore", model.restore)
        button("Sign out", model.signOut)
      }
    } else {
      value("Plan", "Free")
      button("Sign in with browser", model.signIn)
    }
    if let problem = model.accountProblem { note(problem, color: theme.danger) }
    #if TEST_BUILD
    note("Test build. Nothing is sold and no payment is taken.")
    #endif
  }

  #if TEST_BUILD
  @ViewBuilder private var addresses: some View {
    Button { advanced.toggle() } label: {
      HStack {
        Text("Advanced").font(.display(24))
        Spacer()
        Image(systemName: "chevron.down").font(.system(size: 12, weight: .semibold)).rotationEffect(.degrees(advanced ? 180 : 0))
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel("Advanced")
    .accessibilityValue(advanced ? "Expanded" : "Collapsed")
    if advanced {
      address("Relay address", text: $model.relay, field: .relay, save: model.saveRelay,
              help: "The server that passes messages between your phone and this Mac. The pairing code tells your phone which one to use.")
      address("Account website", text: $model.web, field: .web, save: model.saveWeb,
              help: "Where you sign in, and where this Mac checks for Pro. Leave it empty to use the test unlock.")
    }
  }

  private func address(_ title: String, text: Binding<String>, field: Field, save: @escaping () -> Void, help: String) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title).font(.system(size: 13, weight: .semibold))
      HStack(spacing: 8) {
        TextField(title, text: text, prompt: Text("https://").foregroundColor(theme.muted))
          .textFieldStyle(.plain).font(.system(size: 13)).labelsHidden()
          .focused($typing, equals: field).onSubmit(save)
          .padding(.horizontal, 10).frame(height: 28)
          .background(theme.row, in: RoundedRectangle(cornerRadius: 8))
          .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(typing == field ? theme.accent : theme.outline, lineWidth: typing == field ? 2.5 : 1.5))
          .accessibilityLabel(title).accessibilityHint(help)
        Button("Save", action: save).buttonStyle(BlockButton(theme: theme)).fixedSize().accessibilityLabel("Save \(title.lowercased())")
      }
      note(help)
    }
  }
  #endif

  // MARK: Pieces

  private func section<Content: View>(_ title: String? = nil, @ViewBuilder content: () -> Content) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      if let title { Text(title).font(.display(24)).accessibilityAddTraits(.isHeader) }
      content()
    }
    .padding(.horizontal, 20).padding(.vertical, 14)
    .frame(maxWidth: .infinity, alignment: .leading)
    .overlay(alignment: .bottom) { theme.outline.opacity(0.18).frame(height: 1) }
  }

  private func toggle(_ title: String, isOn: Binding<Bool>) -> some View {
    Toggle(isOn: isOn) { Text(title).font(.system(size: 13)).frame(maxWidth: .infinity, alignment: .leading) }
      .toggleStyle(RingSwitch(theme: theme, light: light))
  }

  private func value(_ title: String, _ value: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 12) {
      Text(title).font(.system(size: 13))
      Spacer(minLength: 0)
      Text(value).font(.system(size: 13, weight: .semibold)).multilineTextAlignment(.trailing).textSelection(.enabled)
    }
    .accessibilityElement(children: .combine)
  }

  private func button(_ title: String, _ action: @escaping () -> Void) -> some View {
    Button(title, action: action).buttonStyle(BlockButton(theme: theme, wide: true))
  }

  private func note(_ text: String, color: Color? = nil) -> some View {
    Text(text).font(.system(size: 11)).foregroundStyle(color ?? theme.muted).fixedSize(horizontal: false, vertical: true)
  }

  /// Without a relay and account website built in, there is nothing to set up.
  private static func offersPhone(_ model: Model) -> Bool {
    #if TEST_BUILD
    return true
    #else
    return model.account != nil && model.canPair
    #endif
  }
}

private struct ContentHeight: PreferenceKey {
  static var defaultValue: CGFloat = 0
  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}
