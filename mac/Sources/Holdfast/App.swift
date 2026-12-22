import AppKit
import Carbon
import Combine
import HoldCore
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate, NSPopoverDelegate {
  private var model: Model!
  private var item: NSStatusItem!
  private let popover = NSPopover()
  private var closed = Date.distantPast
  private var fallback: NSWindow?
  private var iconShown: (held: Bool, phone: Bool)?
  private var watching: Set<AnyCancellable> = []

  func applicationDidFinishLaunching(_ notification: Notification) {
    do {
      model = Model(store: try DeviceStore(file: Settings.devicesFile), macId: try Settings.macId())
    } catch {
      let alert = NSAlert()
      alert.messageText = "Holdfast cannot read its settings in \(Settings.directory.path): \(error.localizedDescription)"
      alert.runModal()
      exit(1)
    }
    NSApp.mainMenu = mainMenu()

    // Starts among the visible icons on a full menu bar; wherever the person drags it afterwards wins.
    UserDefaults.standard.register(defaults: ["NSStatusItem Preferred Position HoldfastControls": 300.0])
    item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    item.autosaveName = "HoldfastControls"
    item.button?.imagePosition = .imageLeading
    item.button?.font = .monospacedDigitSystemFont(ofSize: 13, weight: .medium)
    item.button?.target = self
    item.button?.action = #selector(toggle)

    popover.contentViewController = controls()
    popover.behavior = .transient
    popover.delegate = self

    model.$status.combineLatest(model.$phones.map { $0.contains { $0.presence == .connected } }.removeDuplicates())
      .sink { [weak self] in self?.drawIcon($0, phone: $1) }.store(in: &watching)
    // Stays open while the code is needed or a field is being typed in, and comes forward when a phone asks to be let in.
    model.$pairing.map { $0?.decision == .waiting }.combineLatest(model.$typing).map { $0 || $1 }.removeDuplicates()
      .sink { [weak self] in self?.popover.behavior = $0 ? .applicationDefined : .transient }.store(in: &watching)
    model.$pairing.map { $0?.decision == .waiting ? $0?.phone : nil }.removeDuplicates().compactMap { $0 }
      .receive(on: DispatchQueue.main).sink { [weak self] _ in self?.show() }.store(in: &watching)

    // Anchoring before the menu bar has placed the icon would leave it in the hidden overflow.
    if !launchedAtLogin { DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { self.show() } }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows visible: Bool) -> Bool {
    show()
    return false
  }

  func applicationWillTerminate(_ notification: Notification) { model?.quitting() }

  func popoverDidClose(_ notification: Notification) {
    closed = Date()
    model.showingSettings = false
  }

  private var launchedAtLogin: Bool {
    NSAppleEventManager.shared().currentAppleEvent?.paramDescriptor(forKeyword: AEKeyword(keyAEPropData))?.enumCodeValue
      == OSType(keyAELaunchedAsLogInItem)
  }

  private func controls() -> NSViewController {
    let controller = NSHostingController(rootView: PopoverView(model: model))
    controller.sizingOptions = .preferredContentSize
    return controller
  }

  private func drawIcon(_ status: HoldStatus, phone: Bool) {
    guard let button = item.button else { return }
    let title = status.held ? " " + Clock.short(status.remainingSeconds) : ""
    if button.image == nil || iconShown?.held != status.held || iconShown?.phone != phone {
      button.image = StatusIcon.image(held: status.held, phone: phone)
      iconShown = (status.held, phone)
    }
    if button.title != title { button.title = title }
    button.setAccessibilityLabel(status.held ? "Holdfast, awake, \(Clock.short(status.remainingSeconds)) left" : "Holdfast, no session")
    button.setAccessibilityValue(phone ? "Phone connected" : nil)
    button.toolTip = phone ? "Phone connected" : nil
  }

  @objc private func toggle() {
    // The click that dismisses the popover also lands here.
    if popover.isShown { popover.close() } else if Date().timeIntervalSince(closed) > 0.25 { show() }
  }

  private func show() {
    NSApp.activate(ignoringOtherApps: true)
    guard let button = item.button, button.window?.screen != nil else { return showWindow() }
    fallback?.close()
    if !popover.isShown { popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY) }
    guard let window = popover.contentViewController?.view.window else { return }
    if let content = window.contentView, let frame = content.superview, !frame.subviews.contains(where: { $0 is NSHostingView<PopoverBackdrop> }) {
      let backdrop = NSHostingView(rootView: PopoverBackdrop(model: model))
      backdrop.frame = frame.bounds
      backdrop.autoresizingMask = [.width, .height]
      frame.addSubview(backdrop, positioned: .below, relativeTo: content)
    }
    window.makeKey()
  }

  /// With the icon turned off in System Settings, the same controls open in a small window.
  private func showWindow() {
    let window = fallback ?? NSWindow(contentViewController: controls())
    if fallback == nil {
      window.title = "Holdfast"
      window.styleMask = [.titled, .closable]
      window.isReleasedWhenClosed = false
      window.center()
      fallback = window
    }
    window.makeKeyAndOrderFront(nil)
  }

  @objc private func openSettings() {
    show()
    model.showingSettings = true
  }

  private func mainMenu() -> NSMenu {
    let app = NSMenu()
    app.addItem(withTitle: "Settings…", action: #selector(openSettings), keyEquivalent: ",").target = self
    app.addItem(.separator())
    app.addItem(withTitle: "Hide Holdfast", action: #selector(NSApplication.hide), keyEquivalent: "h")
    app.addItem(withTitle: "Quit Holdfast", action: #selector(NSApplication.terminate), keyEquivalent: "q")
    let edit = NSMenu(title: "Edit")
    edit.addItem(withTitle: "Cut", action: #selector(NSText.cut), keyEquivalent: "x")
    edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "Paste", action: #selector(NSText.paste), keyEquivalent: "v")
    edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll), keyEquivalent: "a")
    let window = NSMenu(title: "Window")
    window.addItem(withTitle: "Close", action: #selector(NSWindow.performClose), keyEquivalent: "w")
    let menu = NSMenu()
    for part in [app, edit, window] {
      let entry = NSMenuItem()
      entry.submenu = part
      menu.addItem(entry)
    }
    return menu
  }
}
