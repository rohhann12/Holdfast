import HoldCore
import SwiftUI

struct PopoverView: View {
  static let width: CGFloat = 336
  private static let phonesShown = 3
  @ObservedObject var model: Model
  @State private var hovered: Int?
  /// Minutes picked while the rope is being dragged, and where the ring was when that began.
  @State private var dragged: Int?
  @State private var dragStart: Double?
  @State private var askingLid = false
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceMotion) private var still

  private var held: Bool { model.status.held }
  private var theme: Theme { .current(held: held, dark: scheme == .dark) }

  var body: some View {
    VStack(spacing: 0) {
      if let window = model.pairing, window.decision == .waiting, let phone = window.phone {
        approval(phone)
      } else if let window = model.pairing, window.phone == nil, let qr = model.qr {
        pairing(window, qr)
      } else if model.showingSettings {
        SettingsPage(model: model, theme: theme, light: scheme != .dark)
          .transition(still ? .identity : .move(edge: .trailing))
      } else {
        VStack(spacing: 0) {
          session
          phone
        }
        .transition(still ? .identity : .move(edge: .leading))
      }
      footer
    }
    .clipped()
    .frame(width: Self.width)
    .foregroundStyle(theme.text)
    .background(theme.field)
    .animation(still ? nil : .easeOut(duration: 0.25), value: held)
    .animation(still ? nil : .easeOut(duration: 0.22), value: model.showingSettings)
  }

  // MARK: Session

  private var session: some View {
    VStack(alignment: .leading, spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        Text(state).font(.system(size: 13, weight: .semibold)).foregroundStyle(theme.muted)
        if held {
          timer
        } else {
          Text(hovered.map(preview) ?? "Keep it awake for")
            .font(.display(42)).lineLimit(1).minimumScaleFactor(0.7)
        }
      }
      .padding(.horizontal, 20)
      rope
      VStack(spacing: 10) {
        if held {
          TimeControls(model: model, theme: theme).padding(.bottom, 6)
          Button("End session") { model.end() }.buttonStyle(BlockButton(theme: theme, kind: .solid, wide: true))
        } else {
          option("Keep the screen on too", isOn: $model.keepDisplayOn)
        }
        if let lid = model.lidReport { lidSwitch(lid) }
        if let problem = model.problem {
          Text(problem).font(.system(size: 12, weight: .semibold)).foregroundStyle(theme.danger)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        if let battery = batteryNote {
          Text(battery).font(.system(size: 12, weight: .semibold)).foregroundStyle(outlasts ? theme.danger : theme.text)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        if let limit = limitNote {
          Text(limit).font(.system(size: 12, weight: .semibold))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        if let lidNote {
          Text(lidNote).font(.system(size: 12, weight: .semibold))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        Text(model.lidReport?.mode == .active
          ? "You can close the lid now. Choosing Sleep, a low battery, heat, or changing the charger or a display while it’s closed can still put it to sleep."
          : "Closing the lid, choosing Sleep or a low battery still puts it to sleep.")
          .font(.system(size: 11)).foregroundStyle(theme.muted)
          .fixedSize(horizontal: false, vertical: true)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
      .padding(.horizontal, 20)
    }
    .padding(.top, 18)
    .padding(.bottom, 16)
  }

  private var timer: some View {
    let text = Clock.countdown(dragged.map { $0 * 60 } ?? model.status.remainingSeconds)
    let ems = text.reduce(0) { $0 + ($1 == ":" ? 0.21 : 0.41) }
    return TimerText(text: text, size: min(104, (Self.width - 40) / ems))
      .frame(height: 104 * 0.8)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Time left")
      .accessibilityValue("\(Clock.short(model.status.remainingSeconds)), until \(Clock.until(model.status.remainingSeconds))\(outlasts ? ". \(batteryNote ?? "")" : "")")
      .accessibilityAdjustableAction { direction in
        switch direction {
        case .increment: model.extend(minutes: 15)
        case .decrement: model.shorten(minutes: 15)
        @unknown default: break
        }
      }
  }

  private var state: String {
    if let dragged { return "Let go to stay awake until \(Clock.until(dragged * 60))" }
    if held { return "Awake until \(Clock.until(model.status.remainingSeconds))" + (model.status.keepDisplayOn ? ", screen on" : "") }
    return model.reachable ? "Idle sleep is off so your phone can reach it" : "This Mac sleeps when idle"
  }

  private var limitNote: String? {
    if model.status.cutByBattery && dragged == nil { return "Unplugged, so this session was cut to 8 hours." }
    let atLimit = (dragged.map { $0 * 60 } ?? model.status.remainingSeconds) > model.status.maxSeconds - 60
    if model.status.onAC { return atLimit ? "24 hours is the longest." : nil }
    return !held || atLimit ? "Plug in for more than 8 hours." : nil
  }

  /// The time being looked at: dragged to, hovered over, or running.
  private var considered: Int {
    if let dragged { return dragged * 60 }
    return held ? model.status.remainingSeconds : hovered.map { reachable($0) ? Stops.minutes[$0] * 60 : 0 } ?? 0
  }

  private var outlasts: Bool { model.status.batterySeconds.map { considered > $0 } ?? false }

  private var batteryNote: String? {
    guard !model.status.onAC else { return nil }
    guard let left = model.status.batterySeconds else { return model.status.batteryPercent.map { "Battery at \($0)%, no estimate yet." } }
    guard left < model.status.maxSeconds else { return nil }
    return outlasts ? "Battery will probably run out first, about \(Clock.until(left))." : "Battery should last until about \(Clock.until(left))."
  }

  @ViewBuilder private func lidSwitch(_ lid: LidReport) -> some View {
    if askingLid {
      VStack(alignment: .leading, spacing: 8) {
        Text("Closed, it keeps running and gets warm. Don’t put it in a bag or cover it.")
          .font(.system(size: 13, weight: .semibold)).fixedSize(horizontal: false, vertical: true)
        HStack(spacing: 8) {
          Button("Cancel") { askingLid = false }.buttonStyle(BlockButton(theme: theme, wide: true))
          Button("Turn on") {
            askingLid = false
            model.acceptLidWarning()
          }
          .buttonStyle(BlockButton(theme: theme, kind: .solid, wide: true))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    } else {
      option("Keep going with the lid closed", isOn: Binding(get: { lid.mode != .off && lid.mode != .setup && lid.stop == nil }, set: { on in
        if on && lid.mode == .setup { askingLid = true } else { model.setLid(on) }
      }))
    }
  }

  private var lidNote: String? {
    switch model.lidReport?.stop {
    case .battery: return "Closed-lid mode stopped at \(LidProtection.lowestPercent)% battery."
    case .heat: return "Closed-lid mode stopped because the Mac got too hot."
    case .slept: return "The Mac slept with the lid closed. Changing the charger or a display can cause that."
    case .refused: return "macOS didn’t accept closed-lid mode, so it’s off."
    case nil: return nil
    }
  }

  private func reachable(_ index: Int) -> Bool { Stops.minutes[index] * 60 <= model.status.maxSeconds }

  private func tooLong(_ index: Int) -> Bool { model.status.batterySeconds.map { Stops.minutes[index] * 60 > $0 } ?? false }

  private func preview(_ index: Int) -> String {
    reachable(index) ? "Until \(Clock.until(Stops.minutes[index] * 60))" : "Plug in for \(Stops.labels[index])"
  }

  private var rope: some View {
    let fraction = held
      ? Stops.fraction(dragged.map(Double.init) ?? Double(model.status.remainingSeconds) / 60)
      : hovered.map { reachable($0) ? Double($0 + 1) / Double(Stops.minutes.count) : 0 } ?? 0
    return VStack(spacing: 0) {
      RopeLine(fraction: fraction, sag: held ? 0 : 14, limit: Stops.fraction(Double(model.status.maxSeconds) / 60),
               battery: model.status.batterySeconds.flatMap { $0 < model.status.maxSeconds ? Stops.fraction(Double($0) / 60) : nil }, theme: theme)
        .animation(still || dragged != nil ? nil : .spring(response: 0.35, dampingFraction: 0.75), value: fraction)
      Color.clear.frame(height: 22)
    }
    .overlay {
      GeometryReader { box in
        let column = RopeLine.x(1 / Double(Stops.minutes.count), width: box.size.width) - RopeLine.x(0, width: box.size.width)
        ForEach(Stops.minutes.indices, id: \.self) { index in
          stop(index)
            .frame(width: column, height: box.size.height)
            .position(x: RopeLine.x(Double(index + 1) / Double(Stops.minutes.count), width: box.size.width), y: box.size.height / 2)
        }
      }
    }
    .contentShape(Rectangle())
    .gesture(drag, including: held ? .all : .subviews)
    .onChange(of: held) { _ in (dragged, dragStart) = (nil, nil) }
    .onDisappear { (dragged, dragStart) = (nil, nil) }
    .help(held ? "Drag to change when it ends" : "")
    .worksOnFirstClick()
  }

  /// Moves the ring by the distance dragged, so grabbing the rope anywhere never makes it jump.
  private var drag: some Gesture {
    DragGesture(minimumDistance: 3)
      .onChanged { move in
        guard held else { return }
        let start = dragStart ?? Stops.fraction(Double(model.status.remainingSeconds) / 60)
        dragStart = start
        let picked = Stops.minutes(at: start + move.translation.width / (Self.width - RopeLine.start - RopeLine.end))
        dragged = min(max(picked, HoldManager.shortest / 60), model.status.maxSeconds / 60)
      }
      .onEnded { _ in
        if held, let dragged { model.setRemaining(seconds: dragged * 60) }
        (dragged, dragStart) = (nil, nil)
      }
  }

  @ViewBuilder private func stop(_ index: Int) -> some View {
    let label = VStack {
      Spacer()
      Text(Stops.labels[index]).font(.display(19)).opacity(!reachable(index) ? 0.4 : held ? 0.75 : 1)
    }
    .frame(maxWidth: .infinity)
    if held {
      label.accessibilityHidden(true)
    } else {
      Button {
        guard reachable(index) else { return }
        hovered = nil
        model.hold(minutes: Stops.minutes[index])
      } label: { label.contentShape(Rectangle()) }
        .buttonStyle(.plain)
        .onHover { inside in
          if inside { hovered = index } else if hovered == index { hovered = nil }
        }
        .accessibilityLabel(reachable(index) ? "Keep awake for \(Stops.spoken[index])\(tooLong(index) ? ", battery will probably run out first" : "")" : "\(Stops.spoken[index]), plug in first")
    }
  }

  // MARK: Phone

  private var phone: some View {
    VStack(alignment: .leading, spacing: 10) {
      ForEach(model.phones.prefix(Self.phonesShown)) { phone in
        PhoneRow(phone: phone, detail: phone.detail(model), theme: theme) { model.remove(phone.device) }
      }
      if model.phones.count > Self.phonesShown {
        Text("\(model.phones.count - Self.phonesShown) more in Settings").font(.system(size: 11)).foregroundStyle(theme.muted)
      }
      if !model.unlocked {
        locked
      } else if model.phones.isEmpty {
        row("Control it from your phone", detail: model.canPair ? "Scan a code with the free app" : "Add a relay address in Settings first") {
          if model.canPair { pairButton("Pair phone") } else { small("Settings") { model.showingSettings = true } }
        }
      } else if !model.phoneControl {
        row("Phone control is off", detail: "Your phone stays paired") { small("Turn on") { model.setPhoneControl(true) } }
      } else if !model.connected {
        row("Phone link is offline", detail: "\(model.relayState). Your phone stays paired") { small("Pair another") { model.pair() } }
      } else {
        Button("Pair another phone") { model.pair() }.buttonStyle(BlockButton(theme: theme, wide: true))
      }
      if model.unlocked && model.phoneControl {
        option("Stay reachable when idle", isOn: Binding(get: { model.stayAvailable }, set: model.setStayAvailable))
      }
    }
    .padding(.horizontal, 20)
    .padding(.vertical, 14)
    .background(theme.sheet)
    .overlay(alignment: .top) { theme.outline.frame(height: 1.5) }
  }

  @ViewBuilder private var locked: some View {
    if model.account == nil {
      #if TEST_BUILD
      row("Phone control is locked", detail: "Test build, nothing is charged") {
        if model.entitlement.restorable {
          small("Restore") { model.changeEntitlement { $0.restore() } }
        } else {
          small("Unlock (test)") { model.changeEntitlement { $0.unlock() } }
        }
      }
      #else
      row("Phone control isn’t in this version", detail: "The timer on this Mac is free") {}
      #endif
    } else if let code = model.userCode {
      row("Check for \(code)", detail: "Approve in your browser only if it matches") { small("Cancel", model.cancelSignIn) }
    } else if let email = model.email {
      row("Phone control needs Pro", detail: model.accountProblem ?? "\(email) is on Free") { small("Restore", model.restore) }
    } else {
      row("Phone control needs Pro", detail: model.accountProblem ?? "This Mac’s timer is free, no account needed") { small("Sign in", model.signIn) }
    }
  }

  private func row<Action: View>(_ title: String, detail: String, @ViewBuilder action: () -> Action) -> some View {
    HStack(spacing: 10) {
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.system(size: 13, weight: .semibold)).lineLimit(1)
        Text(detail).font(.system(size: 11)).foregroundStyle(theme.muted).lineLimit(2)
      }
      Spacer(minLength: 0)
      action()
    }
  }

  private func small(_ title: String, _ action: @escaping () -> Void) -> some View {
    Button(title, action: action).buttonStyle(BlockButton(theme: theme)).fixedSize()
  }

  private func pairButton(_ title: String) -> some View {
    Button(title) { model.pair() }.buttonStyle(BlockButton(theme: theme, kind: .solid)).fixedSize()
  }

  private func option(_ title: String, isOn: Binding<Bool>) -> some View {
    Toggle(isOn: isOn) { Text(title).font(.system(size: 13)).frame(maxWidth: .infinity, alignment: .leading) }
      .toggleStyle(RingSwitch(theme: theme, light: scheme != .dark))
  }

  // MARK: Pairing

  private func pairing(_ window: PairingWindow, _ qr: NSImage) -> some View {
    VStack(spacing: 14) {
      Text("Scan, then type the code").font(.display(34)).frame(maxWidth: .infinity, alignment: .leading)
      Image(nsImage: qr).interpolation(.none).resizable().frame(width: 200, height: 200)
        .padding(12)
        .background(.white, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(theme.outline, lineWidth: 2))
        .accessibilityLabel("Pairing QR code")
      HStack(spacing: 8) {
        ForEach(Array(window.code.enumerated()), id: \.offset) { _, digit in
          Text(String(digit)).font(.display(46))
            .foregroundStyle(theme.onAccent)
            .frame(width: 50, height: 56)
            .background(theme.accent, in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(theme.outline, lineWidth: 2))
        }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Pairing code \(window.code.map(String.init).joined(separator: " "))")
      Text(model.connected
        ? "In Holdfast on your phone, choose Pair my Mac. Expires in \(Clock.countdown(max(0, Int(window.expires.timeIntervalSinceNow))))."
        : "\(model.relayState). Your phone can’t pair until this Mac connects.")
        .font(.system(size: 12))
        .foregroundStyle(model.connected ? theme.muted : theme.danger)
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
      Button("Cancel") { model.cancelPairing() }.buttonStyle(BlockButton(theme: theme, wide: true))
    }
    .padding(20)
  }

  private func approval(_ phone: PairingWindow.Phone) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      Text("Let “\(phone.name)” control this Mac?").font(.display(38)).fixedSize(horizontal: false, vertical: true)
      Text("It can start, change and end sessions, and see the time left. It can’t unlock this Mac or see the screen.")
        .font(.system(size: 13)).foregroundStyle(theme.muted).fixedSize(horizontal: false, vertical: true)
      HStack(spacing: 8) {
        Button("Deny") { model.decide(allow: false) }.buttonStyle(BlockButton(theme: theme, wide: true))
        Button("Allow") { model.decide(allow: true) }.buttonStyle(BlockButton(theme: theme, kind: .accent, wide: true))
      }
    }
    .padding(20)
  }

  private var footer: some View {
    HStack {
      if !model.showingSettings { Button("Settings…") { model.showingSettings = true } }
      Spacer()
      Button("Quit Holdfast") { NSApp.terminate(nil) }
    }
    .buttonStyle(.plain)
    .font(.system(size: 12, weight: .medium))
    .padding(.horizontal, 20)
    .frame(height: 36)
    .background(theme.sheet)
    .overlay(alignment: .top) { theme.outline.opacity(0.18).frame(height: 1) }
  }
}

private extension View {
  /// Without this, the press that brings the popover forward does not start a drag.
  @ViewBuilder func worksOnFirstClick() -> some View {
    if #available(macOS 15, *) { allowsWindowActivationEvents(true) } else { self }
  }
}

/// Carries the field colour into the popover's arrow and edges.
struct PopoverBackdrop: View {
  @ObservedObject var model: Model
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Theme.current(held: model.status.held, dark: scheme == .dark).field.ignoresSafeArea()
  }
}
