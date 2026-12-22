import AppKit
import CoreImage.CIFilterBuiltins
import HoldCore
import ServiceManagement

struct Phone: Identifiable, Equatable {
  let device: PairedDevice
  let presence: Presence
  var id: String { device.id }
}

final class Model: ObservableObject {
  let manager = HoldManager(backend: AssertionBackend(), onAC: Mac.onAC, charge: Mac.charge)
  private let api: PhoneAPI
  private var lid: LidProtection!
  private var lidWasClosed = false
  private let availability = AssertionBackend(label: "Holdfast is available to your phone")
  private var client: RelayClient?
  private var timer: Timer?
  private var ticks = 0
  private let macId: String
  /// Nil in the isolated demo, where no account server is configured.
  private(set) var account: Account?

  @Published var status: HoldStatus
  /// Connected phones first, newest pairing on top so polling never reorders them, then the most recently seen.
  @Published var phones: [Phone] = []
  @Published var lidReport: LidReport?
  @Published var pairing: PairingWindow?
  @Published var qr: NSImage?
  @Published var phoneControl = Settings.phoneControl
  @Published var stayAvailable = Settings.stayAvailable
  @Published var relay = Settings.relay
  #if TEST_BUILD
  @Published var entitlement = Settings.entitlement
  #endif
  @Published var web = Settings.web
  @Published var unlocked = false
  @Published var email: String?
  @Published var userCode: String?
  @Published var accountProblem: String?
  @Published var relayState = "Off"
  @Published var connected = false
  @Published var keepDisplayOn = false
  @Published var launchAtLogin = SMAppService.mainApp.status
  @Published var problem: String?
  @Published var showingSettings = false
  /// Someone is in a text field, so the popover has to stay.
  @Published var typing = false

  init(store: DeviceStore, macId: String) {
    self.macId = macId
    var gate: () -> Bool = { false }
    api = PhoneAPI(manager: manager, store: store, macId: macId, macName: Mac.name,
                   available: { Settings.phoneControl && Settings.stayAvailable },
                   unlocked: { gate() })
    status = manager.status()
    LidGuard.restoreAfterCrash()
    lid = LidProtection(control: GuardedLid(), wanted: Settings.keepGoingClosed, warned: Settings.lidWarned, conditions: { [manager] in
      let status = manager.status()
      return Mac.lidConditions(onAC: status.onAC, percent: status.batteryPercent)
    })
    api.lid = { [weak self] in self?.lid.report }
    api.setLid = { [weak self] in self?.setLid($0) }
    api.onChange = { [weak self] in self?.refresh() }
    gate = { [weak self] in self?.isUnlocked ?? false }
    makeAccount()
    unlocked = isUnlocked
    if remoteOn { connect() }
    applyAvailability()
    account?.refresh()
    let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
    RunLoop.main.add(timer, forMode: .common)
    self.timer = timer
    let workspace = NSWorkspace.shared.notificationCenter
    workspace.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { [weak self] _ in
      self?.lid.willSleep()
      self?.client?.pauseForSleep()
    }
    workspace.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
      self?.client?.resume()
      self?.refresh()
    }
    refresh()
  }

  private func tick() {
    if let window = api.window, window.expires <= Date() { api.closePairing() }
    ticks += 1
    if ticks % 300 == 0 { account?.refresh() }
    // A Pro answer that has aged out locks here even with no server to say so.
    if unlocked != isUnlocked { entitlementChanged() }
    refresh()
  }

  private func refresh() {
    status = manager.status()
    updateLid()
    let now = Date(), store = api.store, reachable = connected && unlocked && phoneControl
    let all = store.devices.reversed().map { Phone(device: $0, presence: .of(lastSeen: store.lastSeen($0.id), reachable: reachable, now: now)) }
    let quiet = all.filter { $0.presence != .connected }
      .sorted { (store.lastSeen($0.id) ?? .distantPast) > (store.lastSeen($1.id) ?? .distantPast) }
    let next = all.filter { $0.presence == .connected } + quiet
    if phones != next { phones = next }
    if pairing?.secret != api.window?.secret {
      qr = api.window.flatMap(makeQR)
    }
    pairing = api.window
  }

  private func updateLid() {
    lid.update(held: status.held, remainingSeconds: status.remainingSeconds)
    let report = lid.report, closed = report?.closed == true && lid.active
    if closed != lidWasClosed {
      lidWasClosed = closed
      manager.setScreenClosed(closed)
      if closed { Mac.darkenBuiltInScreen() }
    }
    if lidReport != report { lidReport = report }
  }

  func setLid(_ on: Bool) {
    lid.set(on)
    Settings.keepGoingClosed = lid.wanted
    refresh()
  }

  /// After the warning about heat has been read.
  func acceptLidWarning() {
    lid.acceptWarning()
    Settings.lidWarned = true
    Settings.keepGoingClosed = true
    refresh()
  }

  /// The app is quitting. The guard would notice by itself, this is only sooner.
  func quitting() { lid.set(false) }

  private func makeQR(_ window: PairingWindow) -> NSImage? {
    guard let id = try? Settings.macId(), let url = RelayFrame.relayURL(relay) else { return nil }
    let payload = QRPayload(relay: url.absoluteString, id: id, name: Mac.name, secret: window.secret)
    let filter = CIFilter.qrCodeGenerator()
    guard let data = try? JSONEncoder().encode(payload) else { return nil }
    filter.message = data
    filter.correctionLevel = "M"
    guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)),
      let image = CIContext().createCGImage(output, from: output.extent)
    else { return nil }
    return NSImage(cgImage: image, size: NSSize(width: 220, height: 220))
  }

  /// Stays connected after a re-lock, so the phone is told "locked" and not "offline".
  private var remoteOn: Bool {
    #if TEST_BUILD
    if account == nil { return phoneControl && entitlement.restorable }
    #endif
    return phoneControl && account != nil
  }
  var canPair: Bool { RelayFrame.relayURL(relay) != nil }
  /// Idle sleep is held off for the phone, with or without a timed session.
  var reachable: Bool { unlocked && phoneControl && stayAvailable }
  private var isUnlocked: Bool {
    #if TEST_BUILD
    if account == nil { return Settings.web.isEmpty && entitlement.unlocked }
    #endif
    return account?.isPro ?? false
  }

  private func makeAccount() {
    account = nil
    guard let url = RelayFrame.relayURL(web) else {
      accountProblem = web.isEmpty ? nil : "The account address must start with https://"
      return
    }
    accountProblem = nil
    let made = Account(web: url, macId: macId, file: Settings.accountFile, send: { request, done in
      URLSession.shared.dataTask(with: request) { data, response, _ in
        DispatchQueue.main.async { done((response as? HTTPURLResponse)?.statusCode ?? 0, data ?? Data()) }
      }.resume()
    }, later: { seconds, work in DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work) })
    made.openBrowser = { NSWorkspace.shared.open($0) }
    made.onChange = { [weak self] in self?.entitlementChanged() }
    account = made
  }

  private func entitlementChanged() {
    unlocked = isUnlocked
    email = account?.session.map { $0.email.isEmpty ? "your account" : $0.email }
    userCode = account?.pending?.userCode
    accountProblem = account?.problem
    if !unlocked { api.closePairing() }
    if client != nil && remoteOn { publishEntitlement() }
    applyAvailability()
    refresh()
  }

  func signIn() { account?.signIn(deviceName: Mac.name) }
  func cancelSignIn() { account?.cancelSignIn() }
  func restore() { account?.refresh() }
  func signOut() { account?.signOut() }

  #if TEST_BUILD
  func saveWeb() {
    account?.signOut()
    Settings.setWeb(web)
    makeAccount()
    entitlementChanged()
  }

  func saveRelay() {
    Settings.setRelay(relay)
    api.closePairing()
    if remoteOn { connect() }
  }

  func changeEntitlement(_ change: (inout TestEntitlement) -> Void) {
    change(&entitlement)
    Settings.entitlement = entitlement
    entitlementChanged()
  }
  #endif

  func setPhoneControl(_ on: Bool) {
    Settings.phoneControl = on
    phoneControl = on
    if on {
      connect()
    } else {
      disconnect()
      api.closePairing()
    }
    applyAvailability()
  }

  func setStayAvailable(_ on: Bool) {
    Settings.stayAvailable = on
    stayAvailable = on
    applyAvailability()
  }

  private func connect() {
    disconnect()
    guard let url = RelayFrame.relayURL(relay), let id = try? Settings.macId(), let socket = RelayFrame.socketURL(relay: url, macId: id),
      let token = try? Settings.macToken()
    else {
      relayState = relay.isEmpty ? "Enter the relay address" : "The relay address must start with https://"
      return
    }
    let client = RelayClient(url: socket, token: token,
                             answer: { [api] in RelayFrame.answer($0, with: api) },
                             onState: { [weak self] text, connected in
                               self?.relayState = text
                               self?.connected = connected
                               self?.refresh()
                             })
    client.onOnline = { [weak self] in self?.publishEntitlement() }
    self.client = client
    client.start()
  }

  private func publishEntitlement() {
    guard let url = RelayFrame.relayURL(relay), let id = try? Settings.macId(), let token = try? Settings.macToken() else { return }
    var request = RelayFrame.grantRequest(relay: url, macId: id, token: token, grant: isUnlocked ? account?.session?.grant : nil)
    #if TEST_BUILD
    if account == nil { request = RelayFrame.entitlementRequest(relay: url, macId: id, token: token, unlocked: isUnlocked) }
    #endif
    URLSession.shared.dataTask(with: request) { [weak self] _, response, _ in
      let ok = (response as? HTTPURLResponse)?.statusCode == 200
      DispatchQueue.main.async { self?.problem = ok ? nil : "The relay did not accept the lock state. Reconnect Phone control." }
    }.resume()
  }

  private func disconnect() {
    client?.stop()
    client = nil
    connected = false
    relayState = "Off"
    refresh()
  }

  /// Stops idle sleep only. The display can still turn off and lock.
  private func applyAvailability() {
    availability.release()
    guard isUnlocked && phoneControl && stayAvailable else { return }
    do { try availability.acquire(seconds: 0, keepDisplayOn: false) } catch { problem = "macOS refused to stay available: \(error)" }
  }

  func pair() {
    showingSettings = false
    if !phoneControl { setPhoneControl(true) }
    api.openPairing()
  }
  func cancelPairing() { api.closePairing() }
  func decide(allow: Bool) {
    do { try api.decide(allow: allow) } catch { problem = "Could not save the phone: \(error.localizedDescription)" }
  }

  func remove(_ device: PairedDevice) {
    do { try api.store.remove(device.id) } catch { problem = "Could not remove the phone: \(error.localizedDescription)" }
    refresh()
  }

  func hold(minutes: Int) { perform { try manager.hold(minutes: minutes, keepDisplayOn: keepDisplayOn) } }
  func extend(minutes: Int) { perform { try manager.extend(minutes: minutes) } }
  func setRemaining(seconds: Int) { perform { try manager.setRemaining(seconds: seconds) } }
  /// Takes time off, but never ends the session.
  func shorten(minutes: Int) {
    guard status.remainingSeconds > HoldManager.shortest else { return }
    setRemaining(seconds: max(HoldManager.shortest, status.remainingSeconds - minutes * 60))
  }
  func end() { perform { manager.release() } }

  private func perform(_ action: () throws -> Void) {
    do {
      try action()
      problem = nil
    } catch {
      problem = "macOS refused the change: \(error)"
    }
    refresh()
  }

  func toggleLaunchAtLogin() {
    do {
      switch SMAppService.mainApp.status {
      case .enabled: try SMAppService.mainApp.unregister()
      case .requiresApproval: SMAppService.openSystemSettingsLoginItems()
      default: try SMAppService.mainApp.register()
      }
    } catch { problem = "Could not change launch at login: \(error.localizedDescription)" }
    launchAtLogin = SMAppService.mainApp.status
  }
}
