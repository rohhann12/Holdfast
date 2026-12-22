import Foundation

/// The phone API, contract v1. Call from one thread only.
public final class PhoneAPI {
  public static let skew: TimeInterval = 60

  private struct Status: Encodable {
    let held: Bool
    let remainingSeconds: Int
    let keepDisplayOn: Bool
    let available: Bool
    let power: String
    let maxSeconds: Int
    let cutByBattery: Bool
    let batteryPercent: Int?
    let batterySeconds: Int?
    let lidClosed: Bool?
    let lidMode: String?
    let lidStop: String?
  }

  private let manager: HoldManager
  public let store: DeviceStore
  private let macId: String
  private let macName: String
  private let available: () -> Bool
  private let unlocked: () -> Bool
  private let now: () -> Date
  private var seen: [String: Date] = [:]
  public private(set) var window: PairingWindow?
  public var onChange: () -> Void = {}
  /// Nil on a Mac without a lid.
  public var lid: () -> LidReport? = { nil }
  public var setLid: (Bool) -> Void = { _ in }

  public init(manager: HoldManager, store: DeviceStore, macId: String, macName: String,
              available: @escaping () -> Bool = { false },
              unlocked: @escaping () -> Bool = { true }, now: @escaping () -> Date = Date.init) {
    self.manager = manager
    self.store = store
    self.macId = macId
    self.macName = macName
    self.available = available
    self.unlocked = unlocked
    self.now = now
  }

  /// Nil while remote control is locked: no code is ever issued then.
  @discardableResult
  public func openPairing() -> PairingWindow? {
    guard unlocked() else { return nil }
    let opened = PairingWindow(now: now())
    window = opened
    onChange()
    return opened
  }

  public func closePairing() {
    window = nil
    onChange()
  }

  /// The person at the Mac answers "Allow this phone?".
  public func decide(allow: Bool) throws {
    guard unlocked(), var open = window, open.expires > now(), let phone = open.phone, open.decision == .waiting else { return }
    if allow {
      let key = Signer.sign("holdfast-device-v1\n\(phone.id)", key: open.secret)
      try store.add(PairedDevice(id: phone.id, name: phone.name, key: key))
    }
    open.decision = allow ? .allowed : .denied
    window = open
    onChange()
  }

  public func handle(_ request: APIRequest) -> APIResponse {
    if request.method == "POST" && request.path == "/v1/pair" { return pair(request) }

    let id = request.headers["x-holdfast-device"] ?? ""
    let time = request.headers["x-holdfast-time"] ?? ""
    let nonce = request.headers["x-holdfast-nonce"] ?? ""
    let signature = request.headers["x-holdfast-signature"] ?? ""
    guard let device = store.device(id) else { return error(401, "unknown_device") }
    let message = "req\n\(request.method)\n\(request.path)\n\(time)\n\(nonce)\n\(Signer.digest(request.body))"
    guard Signer.verify(signature, message: message, key: device.key), (16...64).contains(nonce.count) else {
      return error(401, "bad_signature")
    }
    let current = now().timeIntervalSince1970
    guard let stamp = TimeInterval(time), abs(current - stamp) <= Self.skew else {
      return error(401, "clock_skew", ["serverTime": Int(current)])
    }
    seen = seen.filter { now().timeIntervalSince($0.value) <= Self.skew * 2 }
    let replayKey = id + nonce
    guard seen[replayKey] == nil else { return error(401, "replay") }
    seen[replayKey] = now()
    store.saw(device.id, at: now())

    let (status, body) = unlocked() || request.path == "/v1/unpair"
      ? route(request, device: device) : (403, json(["error": "remote_locked"]))
    return APIResponse(status: status, body: body,
                       signature: Signer.sign("res\n\(nonce)\n\(status)\n\(Signer.digest(body))", key: device.key))
  }

  private func route(_ request: APIRequest, device: PairedDevice) -> (Int, Data) {
    struct Body: Decodable { let minutes: Int; let keepDisplayOn: Bool? }
    let body = try? JSONDecoder().decode(Body.self, from: request.body)
    do {
      switch (request.method, request.path) {
      case ("GET", "/v1/status"):
        break
      case ("POST", "/v1/hold"):
        guard let body else { return (400, json(["error": "bad_request"])) }
        try manager.hold(minutes: body.minutes, keepDisplayOn: body.keepDisplayOn ?? false)
        onChange()
      case ("POST", "/v1/extend"):
        guard let body else { return (400, json(["error": "bad_request"])) }
        try manager.extend(minutes: body.minutes)
        onChange()
      case ("POST", "/v1/set-end"):
        struct End: Decodable { let remainingSeconds: Int }
        guard let end = try? JSONDecoder().decode(End.self, from: request.body) else { return (400, json(["error": "bad_request"])) }
        try manager.setRemaining(seconds: end.remainingSeconds)
        onChange()
      case ("POST", "/v1/lid"):
        struct Lid: Decodable { let on: Bool }
        guard let wish = try? JSONDecoder().decode(Lid.self, from: request.body) else { return (400, json(["error": "bad_request"])) }
        guard let report = lid() else { return (409, json(["error": "no_lid"])) }
        guard report.mode != .setup else { return (409, json(["error": "lid_setup_needed"])) }
        setLid(wish.on)
        onChange()
      case ("POST", "/v1/release"):
        manager.release()
        onChange()
      case ("POST", "/v1/unpair"):
        try store.remove(device.id)
        onChange()
        return (200, Data("{}".utf8))
      default:
        return (404, json(["error": "not_found"]))
      }
    } catch HoldError.invalidMinutes {
      return (400, json(["error": "bad_request"]))
    } catch HoldError.notHeld {
      return (409, json(["error": "not_held"]))
    } catch HoldError.assertionFailed {
      onChange()
      return (500, json(["error": "power_refused"]))
    } catch {
      return (500, json(["error": "storage_failed"]))
    }
    let status = manager.status(), lid = lid()
    let reply = Status(held: status.held, remainingSeconds: status.remainingSeconds,
                       keepDisplayOn: status.keepDisplayOn, available: available(),
                       power: status.onAC ? "ac" : "battery", maxSeconds: status.maxSeconds, cutByBattery: status.cutByBattery,
                       batteryPercent: status.batteryPercent, batterySeconds: status.batterySeconds,
                       lidClosed: lid?.closed, lidMode: lid?.mode.rawValue, lidStop: lid?.stop?.rawValue)
    return (200, (try? JSONEncoder().encode(reply)) ?? Data())
  }

  private func pair(_ request: APIRequest) -> APIResponse {
    struct Body: Decodable { let deviceId: String; let deviceName: String; let proof: String }
    guard let body = try? JSONDecoder().decode(Body.self, from: request.body),
      body.deviceId.count == 32, body.deviceId.allSatisfy({ "0123456789abcdef".contains($0) })
    else { return error(400, "bad_request") }
    let name = String(String.UnicodeScalarView(body.deviceName.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) }))
      .trimmingCharacters(in: .whitespaces)
    guard (1...40).contains(name.count) else { return error(400, "bad_request") }

    guard unlocked(), var open = window, open.expires > now() else {
      if window != nil { closePairing() }
      return error(410, "pairing_closed")
    }
    guard Signer.verify(body.proof, message: "pair\n\(open.code)\n\(body.deviceId)", key: open.secret) else {
      open.attemptsLeft -= 1
      window = open.attemptsLeft > 0 ? open : nil
      onChange()
      return error(403, "wrong_code", ["attemptsLeft": open.attemptsLeft])
    }
    if let phone = open.phone {
      guard phone.id == body.deviceId else { return error(410, "pairing_closed") }
    } else {
      if store.device(body.deviceId) == nil && store.devices.count >= DeviceStore.limit {
        return error(409, "too_many_devices")
      }
      open.phone = PairingWindow.Phone(id: body.deviceId, name: name)
      window = open
      onChange()
    }
    switch open.decision {
    case .waiting: return error(202, "approval_pending")
    case .denied: return error(403, "denied")
    case .allowed: break
    }
    guard let key = store.device(body.deviceId)?.key else { return error(410, "pairing_closed") }
    let reply = json(["id": macId, "name": macName])
    return APIResponse(status: 200, body: reply,
                       signature: Signer.sign("pair-ok\n\(body.deviceId)\n\(Signer.digest(reply))", key: key))
  }

  private func json(_ value: [String: Any]) -> Data {
    (try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])) ?? Data()
  }

  private func error(_ status: Int, _ code: String, _ extra: [String: Any] = [:]) -> APIResponse {
    APIResponse(status: status, body: json(extra.merging(["error": code]) { $1 }), signature: nil)
  }
}
