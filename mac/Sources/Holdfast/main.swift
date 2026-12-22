import AppKit
import HoldCore

if CommandLine.arguments.contains(LidGuard.argument) { LidGuard.run() }

#if TEST_BUILD
// Test hook: throwaway settings folder only. Pairs and approves without a window.
if CommandLine.arguments.contains("--headless") {
  guard ProcessInfo.processInfo.environment["HOLDFAST_HOME"] != nil, let relay = RelayFrame.relayURL(Settings.relay) else {
    FileHandle.standardError.write(Data("--headless needs HOLDFAST_HOME and HOLDFAST_RELAY\n".utf8))
    exit(2)
  }
  guard ["127.0.0.1", "localhost"].contains(relay.host) else {
    FileHandle.standardError.write(Data("--headless only talks to a relay on this Mac\n".utf8))
    exit(2)
  }
  let id = try Settings.macId()
  let api = PhoneAPI(manager: HoldManager(backend: AssertionBackend(), onAC: Mac.onAC, charge: Mac.charge), store: try DeviceStore(file: Settings.devicesFile),
                     macId: id, macName: Mac.name)
  let client = RelayClient(url: RelayFrame.socketURL(relay: relay, macId: id)!, token: try Settings.macToken(),
                           answer: { text in
                             let reply = RelayFrame.answer(text, with: api)
                             try? api.decide(allow: true)
                             return reply
                           },
                           onState: { text, _ in print(text); fflush(stdout) })
  let token = try Settings.macToken()
  client.onOnline = {
    let request = RelayFrame.entitlementRequest(relay: relay, macId: id, token: token, unlocked: true)
    URLSession.shared.dataTask(with: request) { _, response, _ in
      print("entitlement \((response as? HTTPURLResponse)?.statusCode ?? 0)")
      fflush(stdout)
    }.resume()
  }
  let window = api.openPairing()!
  print("\(id) \(window.code) \(window.secret)")
  fflush(stdout)
  client.start()
  RunLoop.main.run()
}
#endif

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
