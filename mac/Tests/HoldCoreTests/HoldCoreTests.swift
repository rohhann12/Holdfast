import XCTest
@testable import HoldCore

final class Fake: PowerBackend {
  var acquired = 0, released = 0
  var seconds = 0
  var display = false
  var refuse = false
  func acquire(seconds: Int, keepDisplayOn: Bool) throws {
    if refuse { throw HoldError.assertionFailed(1) }
    acquired += 1
    self.seconds = seconds
    display = keepDisplayOn
  }
  func release() { released += 1 }
}

final class FakeLid: LidSwitch {
  var accepted = false
  var accepts = true
  var kept: [Int] = [], allowed = 0
  func keep(seconds: Int) {
    kept.append(seconds)
    accepted = accepts
  }
  func allow() {
    allowed += 1
    accepted = false
  }
}

final class HoldCoreTests: XCTestCase {
  var clock = Date(timeIntervalSince1970: 1_800_000_000)
  let backend = Fake()
  var plugged = false
  var charge = Charge()
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  let device = "0123456789abcdef0123456789abcdef"
  lazy var manager = HoldManager(backend: backend, onAC: { [unowned self] in plugged }, charge: { [unowned self] in charge },
                                 now: { [unowned self] in clock })
  lazy var store = try! DeviceStore(file: folder.appendingPathComponent("devices.json"))
  lazy var api = PhoneAPI(manager: manager, store: store, macId: "mac", macName: "Test Mac", now: { [unowned self] in clock })

  override func tearDown() { try? FileManager.default.removeItem(at: folder) }

  func pairRequest(_ window: PairingWindow, code: String? = nil) -> APIRequest {
    let proof = Signer.sign("pair\n\(code ?? window.code)\n\(device)", key: window.secret)
    let body = #"{"deviceId":"\#(device)","deviceName":"iPhone","proof":"\#(proof)"}"#
    return APIRequest(method: "POST", path: "/v1/pair", headers: [:], body: Data(body.utf8))
  }

  func paired() -> String {
    let window = api.openPairing()!
    XCTAssertEqual(api.handle(pairRequest(window)).status, 202)
    XCTAssertNoThrow(try api.decide(allow: true))
    XCTAssertEqual(api.handle(pairRequest(window)).status, 200)
    return Signer.sign("holdfast-device-v1\n\(device)", key: window.secret)
  }

  func signed(_ key: String, _ method: String, _ path: String, _ body: String = "",
              nonce: String = Signer.randomHex(bytes: 16), age: Double = 0) -> APIRequest {
    let time = String(Int(clock.timeIntervalSince1970 - age))
    let data = Data(body.utf8)
    let signature = Signer.sign("req\n\(method)\n\(path)\n\(time)\n\(nonce)\n\(Signer.digest(data))", key: key)
    return APIRequest(method: method, path: path, headers: [
      "x-holdfast-device": device, "x-holdfast-time": time, "x-holdfast-nonce": nonce, "x-holdfast-signature": signature,
    ], body: data)
  }

  func text(_ response: APIResponse) -> String { String(decoding: response.body, as: UTF8.self) }

  func testHoldExpiresAndReleasesOnce() throws {
    try manager.hold(minutes: 1, keepDisplayOn: false)
    XCTAssertEqual(manager.status().remainingSeconds, 60)
    clock += 61
    XCTAssertFalse(manager.status().held)
    manager.release()
    XCTAssertEqual(backend.released, 1)
  }

  func testBounds() {
    XCTAssertThrowsError(try manager.hold(minutes: 0, keepDisplayOn: false))
    XCTAssertThrowsError(try manager.hold(minutes: 1441, keepDisplayOn: false))
    XCTAssertEqual(backend.acquired, 0)
  }

  func testExtendAddsAndCaps() throws {
    XCTAssertThrowsError(try manager.extend(minutes: 5))
    try manager.hold(minutes: 10, keepDisplayOn: true)
    clock += 60
    try manager.extend(minutes: 15)
    XCTAssertEqual(backend.seconds, 24 * 60)
    XCTAssertTrue(manager.status().keepDisplayOn)
    try manager.extend(minutes: 480)
    XCTAssertEqual(manager.status().remainingSeconds, 480 * 60)
  }

  func testMovingTheEnd() throws {
    XCTAssertThrowsError(try manager.setRemaining(seconds: 600), "no session")
    try manager.hold(minutes: 60, keepDisplayOn: true)
    try manager.setRemaining(seconds: 20 * 60)
    XCTAssertEqual(manager.status().remainingSeconds, 20 * 60)
    XCTAssertEqual(backend.seconds, 20 * 60)
    XCTAssertTrue(manager.status().keepDisplayOn)
    try manager.setRemaining(seconds: 1)
    XCTAssertEqual(manager.status().remainingSeconds, 300, "shortening never ends the session")
    XCTAssertThrowsError(try manager.setRemaining(seconds: 0))
    XCTAssertThrowsError(try manager.setRemaining(seconds: 86401))
    XCTAssertTrue(manager.status().held)
  }

  func testBatteryCapsEveryWayIn() throws {
    try manager.hold(minutes: 1440, keepDisplayOn: false)
    XCTAssertEqual(manager.status().remainingSeconds, 8 * 3600)
    XCTAssertFalse(manager.status().cutByBattery)
    clock += 3600
    try manager.extend(minutes: 600)
    XCTAssertEqual(manager.status().remainingSeconds, 8 * 3600)
    try manager.setRemaining(seconds: 86400)
    XCTAssertEqual(manager.status().remainingSeconds, 8 * 3600)
    XCTAssertEqual(backend.seconds, 8 * 3600)
  }

  func testUnpluggingCutsALongSessionForGood() throws {
    plugged = true
    try manager.hold(minutes: 1440, keepDisplayOn: true)
    XCTAssertEqual(manager.status().remainingSeconds, 24 * 3600)
    plugged = false
    clock += 10
    let cut = manager.status()
    XCTAssertEqual(cut.remainingSeconds, 8 * 3600)
    XCTAssertTrue(cut.held && cut.cutByBattery && cut.keepDisplayOn)
    XCTAssertEqual(backend.seconds, 8 * 3600)
    XCTAssertEqual(backend.released, 0, "the session is never dropped")
    plugged = true
    clock += 10
    XCTAssertEqual(manager.status().remainingSeconds, 8 * 3600 - 10)
    XCTAssertTrue(manager.status().cutByBattery)
    try manager.setRemaining(seconds: 10 * 3600)
    XCTAssertEqual(manager.status().remainingSeconds, 10 * 3600)
    XCTAssertFalse(manager.status().cutByBattery)
  }

  func testUnpluggingLeavesShorterSessionsAlone() throws {
    plugged = true
    try manager.hold(minutes: 480, keepDisplayOn: false)
    plugged = false
    XCTAssertEqual(manager.status().remainingSeconds, 8 * 3600)
    XCTAssertFalse(manager.status().cutByBattery)
    XCTAssertEqual(backend.acquired, 1)
  }

  func testARefusedChangeKeepsTheSession() throws {
    try manager.hold(minutes: 60, keepDisplayOn: false)
    backend.refuse = true
    XCTAssertThrowsError(try manager.setRemaining(seconds: 600))
    XCTAssertEqual(manager.status().remainingSeconds, 3600)
  }

  func testPhoneMovesTheEndWithinTheMacsLimit() {
    let key = paired()
    XCTAssertEqual(api.handle(signed(key, "POST", "/v1/set-end", #"{"remainingSeconds":600}"#)).status, 409)
    XCTAssertEqual(api.handle(signed(key, "POST", "/v1/hold", #"{"minutes":60}"#)).status, 200)
    XCTAssertTrue(text(api.handle(signed(key, "POST", "/v1/set-end", #"{"remainingSeconds":600}"#))).contains("\"remainingSeconds\":600"))
    let capped = text(api.handle(signed(key, "POST", "/v1/set-end", #"{"remainingSeconds":86400}"#)))
    XCTAssertTrue(capped.contains("\"remainingSeconds\":28800") && capped.contains("\"power\":\"battery\"") && capped.contains("\"maxSeconds\":28800"))
    plugged = true
    XCTAssertTrue(text(api.handle(signed(key, "POST", "/v1/set-end", #"{"remainingSeconds":86400}"#))).contains("\"remainingSeconds\":86400"))
    for bad in [#"{"remainingSeconds":0}"#, #"{"remainingSeconds":86401}"#, #"{"remainingSeconds":-5}"#, "{}"] {
      XCTAssertEqual(api.handle(signed(key, "POST", "/v1/set-end", bad)).status, 400)
    }
    XCTAssertEqual(manager.status().remainingSeconds, 86400)
  }

  func testAPhoneIsConnectedOnlyWhileItKeepsAsking() {
    let key = paired(), phone = store.devices[0].id
    func presence(_ reachable: Bool = true) -> Presence { .of(lastSeen: store.lastSeen(phone), reachable: reachable, now: clock) }
    XCTAssertEqual(presence(), .quiet(since: nil))
    XCTAssertEqual(api.handle(signed(key, "GET", "/v1/status")).status, 200)
    let seen = clock
    XCTAssertEqual(presence(), .connected)
    XCTAssertEqual(presence(false), .quiet(since: seen), "the relay is down or phone control is off")
    clock += 30
    XCTAssertEqual(presence(), .connected)
    clock += 1
    XCTAssertEqual(presence(), .quiet(since: seen))
    clock = seen - 5
    XCTAssertEqual(presence(), .quiet(since: seen), "a clock moved back is not proof")
  }

  func testOnlyAGenuineRequestCountsAsSeen() {
    let key = paired(), phone = store.devices[0].id
    XCTAssertEqual(api.handle(signed(String(repeating: "0", count: 64), "GET", "/v1/status")).status, 401)
    XCTAssertEqual(api.handle(signed(key, "GET", "/v1/status", age: 120)).status, 401)
    XCTAssertNil(store.lastSeen(phone))
    let request = signed(key, "GET", "/v1/status")
    XCTAssertEqual(api.handle(request).status, 200)
    let seen = clock
    clock += 40
    XCTAssertEqual(api.handle(request).status, 401, "replayed")
    XCTAssertEqual(store.lastSeen(phone), seen)
  }

  func testPairingAndLastSeenSurviveARestart() throws {
    let key = paired(), phone = store.devices[0].id
    _ = api.handle(signed(key, "GET", "/v1/status"))
    let file = folder.appendingPathComponent("devices.json"), again = try DeviceStore(file: file)
    XCTAssertEqual(again.devices, store.devices)
    XCTAssertEqual(again.lastSeen(phone), clock)
    try Data("junk".utf8).write(to: folder.appendingPathComponent("last-seen.json"))
    let damaged = try DeviceStore(file: file)
    XCTAssertEqual(damaged.devices, store.devices, "a broken last-seen file never costs a pairing")
    XCTAssertNil(damaged.lastSeen(phone))
    try store.remove(phone)
    XCTAssertNil(try DeviceStore(file: file).lastSeen(phone))
  }

  func testTheEstimateHoldsStillButFollows() throws {
    charge = Charge(percent: 60, secondsLeft: 2 * 3600)
    let first = try XCTUnwrap(manager.status().batterySeconds)
    XCTAssertEqual(first, 7200, accuracy: 150)
    let end = clock.addingTimeInterval(Double(first))
    for minute in 1...30 {
      clock += 60
      charge = Charge(percent: 60, secondsLeft: 7200 - minute * 60 + (minute % 2 == 0 ? 240 : -240))
      XCTAssertEqual(manager.status().batterySeconds.map { clock.addingTimeInterval(Double($0)) }, end, "macOS wobbling by minutes moves nothing")
    }
    var ends: Set<Date> = []
    for _ in 1...20 {
      clock += 60
      charge = Charge(percent: 40, secondsLeft: 1800)
      ends.insert(clock.addingTimeInterval(Double(manager.status().batterySeconds!)))
    }
    XCTAssertEqual(Double(manager.status().batterySeconds!), 1800, accuracy: 400, "a real drop is followed")
    XCTAssertTrue(ends.allSatisfy { Int($0.timeIntervalSince1970) % 300 == 0 })
  }

  func testNoEstimateIsNeverInvented() throws {
    charge = Charge(percent: 16)
    XCTAssertEqual(manager.status().batteryPercent, 16)
    XCTAssertNil(manager.status().batterySeconds)
    charge = Charge(percent: 16, secondsLeft: 1620)
    XCTAssertNotNil(manager.status().batterySeconds)
    plugged = true
    XCTAssertNil(manager.status().batterySeconds, "mains power")
    XCTAssertEqual(manager.status().batteryPercent, 16)
    plugged = false
    charge = Charge(percent: 17)
    XCTAssertNil(manager.status().batterySeconds, "an old estimate is not kept")
    charge = Charge(percent: 1, secondsLeft: 40)
    XCTAssertGreaterThan(try XCTUnwrap(manager.status().batterySeconds), 0)
  }

  func testABatteryThatWillNotLastChangesNoSession() throws {
    charge = Charge(percent: 20, secondsLeft: 1800)
    try manager.hold(minutes: 240, keepDisplayOn: false)
    XCTAssertEqual(manager.status().remainingSeconds, 240 * 60)
    charge = Charge(percent: 5, secondsLeft: 300)
    clock += 600
    XCTAssertEqual(manager.status().remainingSeconds, 230 * 60)
    XCTAssertFalse(manager.status().cutByBattery)
    XCTAssertEqual(backend.acquired, 1)
  }

  func testPhoneGetsTheBatteryOnlyWhenKnown() {
    let key = paired()
    XCTAssertFalse(text(api.handle(signed(key, "GET", "/v1/status"))).contains("battery" + "Percent"))
    charge = Charge(percent: 16)
    let unknown = text(api.handle(signed(key, "GET", "/v1/status")))
    XCTAssertTrue(unknown.contains("\"batteryPercent\":16") && !unknown.contains("batterySeconds"))
    charge = Charge(percent: 16, secondsLeft: 1800)
    XCTAssertTrue(text(api.handle(signed(key, "GET", "/v1/status"))).contains("\"batterySeconds\":"))
  }

  func lid(_ control: FakeLid, _ state: @escaping () -> LidConditions, wanted: Bool = true, warned: Bool = true) -> LidProtection {
    LidProtection(control: control, wanted: wanted, warned: warned, conditions: state, now: { [unowned self] in clock })
  }

  func testLidNeedsTheWarningFirst() {
    let control = FakeLid(), state = LidConditions(closed: false, onAC: true, percent: 80, hot: false)
    let lid = lid(control, { state }, warned: false)
    lid.set(true)
    lid.update(held: true, remainingSeconds: 60)
    XCTAssertEqual(lid.report?.mode, .setup)
    XCTAssertTrue(control.kept.isEmpty)
    lid.acceptWarning()
    lid.update(held: true, remainingSeconds: 60)
    XCTAssertEqual(lid.report?.mode, .active)
    XCTAssertEqual(control.kept, [60])
  }

  func testLidProtectionEndsWithTheSession() {
    let control = FakeLid(), state = LidConditions(closed: true, onAC: false, percent: 80, hot: false)
    let lid = lid(control, { state })
    lid.update(held: false, remainingSeconds: 0)
    XCTAssertEqual(lid.report?.mode, .ready)
    XCTAssertEqual(control.allowed, 0)
    lid.update(held: true, remainingSeconds: 2)
    XCTAssertTrue(lid.active)
    lid.update(held: false, remainingSeconds: 0)
    XCTAssertFalse(lid.active)
    XCTAssertEqual(control.allowed, 1)
    XCTAssertEqual(lid.report, LidReport(closed: true, mode: .ready, stop: nil))
  }

  func testLowBatteryAndHeatEndLidProtectionAndSayWhy() {
    var state = LidConditions(closed: true, onAC: false, percent: 11, hot: false)
    let control = FakeLid(), lid = lid(control, { state })
    lid.update(held: true, remainingSeconds: 600)
    XCTAssertTrue(lid.active)
    state.percent = 10
    lid.update(held: true, remainingSeconds: 599)
    XCTAssertEqual(lid.report, LidReport(closed: true, mode: .stopped, stop: .battery))
    XCTAssertEqual(control.allowed, 1)
    state.onAC = true
    lid.update(held: true, remainingSeconds: 598)
    XCTAssertFalse(lid.active, "a stop is not undone behind the person's back")
    lid.update(held: false, remainingSeconds: 0)
    XCTAssertEqual(lid.report?.stop, .battery, "the reason is still there after the session")
    lid.update(held: true, remainingSeconds: 600)
    XCTAssertTrue(lid.active, "a new session starts clean")
    state.hot = true
    lid.update(held: true, remainingSeconds: 599)
    XCTAssertEqual(lid.report?.stop, .heat)
    XCTAssertEqual(control.allowed, 2)
  }

  func testLidIsNeverCalledActiveWithoutMacOSAcceptingIt() {
    let control = FakeLid(), state = LidConditions(closed: false, onAC: true, percent: nil, hot: false)
    let lid = lid(control, { state })
    control.accepts = false
    lid.update(held: true, remainingSeconds: 600)
    XCTAssertEqual(lid.report?.mode, .starting)
    for _ in 0..<11 {
      clock += 1
      lid.update(held: true, remainingSeconds: 589)
    }
    XCTAssertEqual(lid.report, LidReport(closed: false, mode: .stopped, stop: .refused))
    control.accepts = true
    lid.set(true)
    lid.update(held: true, remainingSeconds: 588)
    XCTAssertTrue(lid.active)
    control.accepted = false
    XCTAssertEqual(lid.report?.mode, .starting)
  }

  func testLidProtectionComesBackAfterAnOrdinarySleep() {
    let control = FakeLid(), state = LidConditions(closed: false, onAC: true, percent: 80, hot: false)
    let lid = lid(control, { state })
    lid.update(held: true, remainingSeconds: 7200)
    clock += 3600
    control.accepted = false
    control.accepts = false
    lid.update(held: true, remainingSeconds: 3600)
    XCTAssertEqual(lid.report?.mode, .starting)
    control.accepts = true
    clock += 1
    lid.update(held: true, remainingSeconds: 3599)
    XCTAssertTrue(lid.active)
  }

  func testSleepingWithTheLidClosedIsReported() {
    var state = LidConditions(closed: false, onAC: true, percent: 80, hot: false)
    let control = FakeLid(), lid = lid(control, { state })
    lid.update(held: true, remainingSeconds: 600)
    lid.willSleep()
    XCTAssertTrue(lid.active, "choosing Sleep with the lid open is not a failure")
    state.closed = true
    lid.willSleep()
    XCTAssertEqual(lid.report?.stop, .slept)
  }

  func testAMacWithoutALidHasNoLidReport() {
    let control = FakeLid(), state = LidConditions(closed: nil, onAC: true, percent: nil, hot: false)
    let lid = lid(control, { state })
    lid.update(held: true, remainingSeconds: 600)
    XCTAssertNil(lid.report)
    XCTAssertTrue(control.kept.isEmpty)
  }

  func testAClosedLidPausesOnlyTheScreen() throws {
    try manager.hold(minutes: 60, keepDisplayOn: true)
    XCTAssertTrue(backend.display)
    clock += 60
    manager.setScreenClosed(true)
    XCTAssertFalse(backend.display)
    XCTAssertEqual(backend.seconds, 3540)
    XCTAssertTrue(manager.status().keepDisplayOn)
    try manager.extend(minutes: 15)
    XCTAssertFalse(backend.display)
    manager.setScreenClosed(false)
    XCTAssertTrue(backend.display)
  }

  func testPhoneSeesAndSetsTheLid() {
    let key = paired()
    XCTAssertFalse(text(api.handle(signed(key, "GET", "/v1/status"))).contains("lid"))
    XCTAssertTrue(text(api.handle(signed(key, "POST", "/v1/lid", #"{"on":true}"#))).contains("no_lid"))
    var report = LidReport(closed: false, mode: .setup, stop: nil), set: [Bool] = []
    api.lid = { report }
    api.setLid = { set.append($0) }
    let refused = api.handle(signed(key, "POST", "/v1/lid", #"{"on":true}"#))
    XCTAssertEqual(refused.status, 409)
    XCTAssertTrue(text(refused).contains("lid_setup_needed"))
    XCTAssertEqual(set, [])
    report = LidReport(closed: true, mode: .stopped, stop: .heat)
    let reply = text(api.handle(signed(key, "POST", "/v1/lid", #"{"on":true}"#)))
    XCTAssertEqual(set, [true])
    for part in [#""lidClosed":true"#, #""lidMode":"stopped""#, #""lidStop":"heat""#] { XCTAssertTrue(reply.contains(part), part) }
    XCTAssertEqual(api.handle(signed(key, "POST", "/v1/lid", "{}")).status, 400)
  }

  func testContractVectors() {
    let secret = "00112233445566778899aabbccddeeff"
    XCTAssertEqual(Signer.sign("pair\n4821\n\(device)", key: secret), "a23983dbb3253946f4a4885f9c08b97d2bc6c0046d9c19167132abf20dc7a3fc")
    XCTAssertEqual(Signer.sign("holdfast-device-v1\n\(device)", key: secret), "8e08b8d74bafd5f4f91aae69aacfe4d181e3f99402161e7062a45abba03bc3f8")
  }

  func testPairingStoresOwnerOnlyKeyAndClosesWindow() throws {
    let window = api.openPairing()!
    XCTAssertEqual(api.handle(pairRequest(window)).status, 202)
    XCTAssertTrue(store.devices.isEmpty, "nothing is stored before the click on the Mac")
    try api.decide(allow: true)
    let response = api.handle(pairRequest(window))
    XCTAssertEqual(response.status, 200)
    let key = Signer.sign("holdfast-device-v1\n\(device)", key: window.secret)
    XCTAssertEqual(response.signature, Signer.sign("pair-ok\n\(device)\n\(Signer.digest(response.body))", key: key))
    XCTAssertFalse(text(response).contains(key))
    XCTAssertEqual(api.handle(pairRequest(window)).status, 200, "a lost reply can be asked for again")
    let file = folder.appendingPathComponent("devices.json")
    XCTAssertEqual(try FileManager.default.attributesOfItem(atPath: file.path)[.posixPermissions] as? Int, 0o600)
    XCTAssertEqual(try DeviceStore(file: file).devices.first?.key, key)
  }

  func testWrongCodeClosesAfterFiveTries() {
    let window = api.openPairing()!
    let wrong = window.code == "0000" ? "0001" : "0000"
    for left in (0..<5).reversed() {
      let response = api.handle(pairRequest(window, code: wrong))
      XCTAssertEqual(response.status, 403)
      XCTAssertTrue(text(response).contains("\"attemptsLeft\":\(left)"))
    }
    XCTAssertEqual(api.handle(pairRequest(window)).status, 410)
    XCTAssertTrue(store.devices.isEmpty)
  }

  func testPairingExpires() {
    let window = api.openPairing()!
    clock += PairingWindow.lifetime + 1
    XCTAssertEqual(api.handle(pairRequest(window)).status, 410)
  }

  func testDeniedPhoneIsNotStored() throws {
    let window = api.openPairing()!
    XCTAssertEqual(api.handle(pairRequest(window)).status, 202)
    try api.decide(allow: false)
    XCTAssertTrue(text(api.handle(pairRequest(window))).contains("denied"))
    XCTAssertTrue(store.devices.isEmpty)
  }

  func testLockedRemoteIssuesNoCodeAndRefusesCommands() throws {
    var entitlement = TestEntitlement()
    entitlement.restore()
    XCTAssertFalse(entitlement.unlocked, "nothing to restore yet")
    entitlement.unlock()
    api = PhoneAPI(manager: manager, store: store, macId: "mac", macName: "Test Mac",
                   unlocked: { entitlement.unlocked }, now: { [unowned self] in clock })
    let key = paired()
    entitlement.lock()
    XCTAssertNil(api.openPairing())
    XCTAssertTrue(text(api.handle(signed(key, "POST", "/v1/hold", #"{"minutes":5}"#))).contains("remote_locked"))
    XCTAssertEqual(backend.acquired, 0)
    try manager.hold(minutes: 5, keepDisplayOn: false)
    entitlement.restore()
    XCTAssertEqual(api.handle(signed(key, "GET", "/v1/status")).status, 200, "restore keeps the paired phone")
  }

  func testRelayFrames() throws {
    let key = paired()
    let request = signed(key, "GET", "/v1/status")
    let frame = try JSONSerialization.data(withJSONObject: [
      "type": "request", "reqId": "r1", "method": "GET", "path": "/v1/status", "headers": request.headers, "body": "",
    ])
    let reply = try XCTUnwrap(RelayFrame.answer(String(decoding: frame, as: UTF8.self), with: api))
    let value = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(reply.utf8)) as? [String: Any])
    XCTAssertEqual(value["reqId"] as? String, "r1")
    XCTAssertEqual(value["status"] as? Int, 200)
    let body = try XCTUnwrap(value["body"] as? String)
    XCTAssertEqual(value["signature"] as? String,
                   Signer.sign("res\n\(request.headers["x-holdfast-nonce"]!)\n200\n\(Signer.digest(Data(body.utf8)))", key: key))
    XCTAssertNil(RelayFrame.answer("pong", with: api))
  }

  func testRelayAddressRules() throws {
    XCTAssertNil(RelayFrame.relayURL("http://example.com"))
    XCTAssertNil(RelayFrame.relayURL("https://user@example.com"))
    let local = try XCTUnwrap(RelayFrame.relayURL("http://127.0.0.1:8787"))
    XCTAssertEqual(RelayFrame.socketURL(relay: local, macId: "ab")?.absoluteString, "ws://127.0.0.1:8787/v1/mac/ab/socket")
  }

  func testPlainHTTPOnTheLANNeedsTheTestSwitch() {
    XCTAssertNil(RelayFrame.origin("http://10.1.2.3:8790", trustedLAN: false))
    XCTAssertNotNil(RelayFrame.origin("http://10.1.2.3:8790", trustedLAN: true))
    XCTAssertNil(RelayFrame.origin("http://8.8.8.8", trustedLAN: true))
    XCTAssertNil(RelayFrame.origin("http://10.example.com", trustedLAN: true))
  }

  func testAuth() {
    XCTAssertTrue(text(api.handle(signed("k", "GET", "/v1/status"))).contains("unknown_device"))
    let key = paired()
    XCTAssertTrue(text(api.handle(signed("wrong", "GET", "/v1/status"))).contains("bad_signature"))
    XCTAssertTrue(text(api.handle(signed(key, "GET", "/v1/status", age: 120))).contains("clock_skew"))
    let request = signed(key, "GET", "/v1/status")
    XCTAssertEqual(api.handle(request).status, 200)
    XCTAssertTrue(text(api.handle(request)).contains("replay"))
  }

  func testSessionRoutesAndUnpair() {
    let key = paired()
    XCTAssertEqual(api.handle(signed(key, "POST", "/v1/extend", #"{"minutes":5}"#)).status, 409)
    XCTAssertEqual(api.handle(signed(key, "POST", "/v1/hold", #"{"minutes":5}"#)).status, 200)
    XCTAssertTrue(text(api.handle(signed(key, "POST", "/v1/extend", #"{"minutes":5}"#))).contains("\"remainingSeconds\":600"))
    XCTAssertTrue(text(api.handle(signed(key, "POST", "/v1/release"))).contains("\"available\":false"))
    XCTAssertFalse(manager.status().held)
    XCTAssertEqual(api.handle(signed(key, "POST", "/v1/exec")).status, 404)
    XCTAssertEqual(api.handle(signed(key, "POST", "/v1/unpair")).status, 200)
    XCTAssertEqual(api.handle(signed(key, "GET", "/v1/status")).status, 401)
  }

  func testParser() throws {
    XCTAssertNil(try APIRequest.parse(Data("POST /v1/hold HTTP/1.1\r\nContent-Length: 4\r\n\r\nab".utf8)))
    XCTAssertThrowsError(try APIRequest.parse(Data(repeating: 65, count: 9000)))
    XCTAssertThrowsError(try APIRequest.parse(Data("GET / HTTP/1.1\r\nContent-Length: -1\r\n\r\n".utf8)))
  }
}
