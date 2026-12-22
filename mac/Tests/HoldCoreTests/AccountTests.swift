import XCTest
@testable import HoldCore

final class AccountTests: XCTestCase {
  var clock = Date(timeIntervalSince1970: 1_800_000_000)
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  var replies: [(Int, String)] = []
  var sent: [URLRequest] = []
  var opened: [URL] = []

  override func tearDown() { try? FileManager.default.removeItem(at: folder) }

  func make(_ web: String = "https://web.test") -> Account {
    let account = Account(web: URL(string: web)!, macId: "ab", file: folder.appendingPathComponent("account.json"), send: { [unowned self] request, done in
      sent.append(request)
      let reply = replies.isEmpty ? (0, "") : replies.removeFirst()
      done(reply.0, Data(reply.1.utf8))
    }, later: { _, work in work() }, now: { [unowned self] in clock })
    account.openBrowser = { [unowned self] in opened.append($0) }
    return account
  }

  func start(_ verify: String = "https://web.test/device?code=AB") -> (Int, String) {
    (200, #"{"deviceCode":"d","userCode":"AB","verifyUrl":"\#(verify)","interval":2,"expiresIn":600}"#)
  }
  func plan(_ plan: String, mode: String = "test") -> (Int, String) {
    (200, #"{"account":{"email":"a@b.c"},"plan":"\#(plan)","mode":"\#(mode)","grant":"g.sig"}"#)
  }

  func signedIn(_ answer: String = "pro") -> Account {
    let account = make()
    replies = [start(), (202, "{}"), (200, #"{"accessToken":"t"}"#), plan(answer)]
    account.signIn(deviceName: "Mac")
    return account
  }

  func testBrowserSignInReachesProAndPersistsOwnerOnly() throws {
    let account = signedIn()
    XCTAssertTrue(account.isPro)
    XCTAssertEqual(opened.map(\.absoluteString), ["https://web.test/device?code=AB"])
    XCTAssertEqual(sent.last?.value(forHTTPHeaderField: "Authorization"), "Bearer t")
    let path = folder.appendingPathComponent("account.json").path
    XCTAssertEqual(try FileManager.default.attributesOfItem(atPath: path)[.posixPermissions] as? Int, 0o600)
    XCTAssertTrue(make().isPro)
    XCTAssertNil(make("https://other.test").session, "a token never goes to another server")
  }

  func testFreeAccountThenRestoreAfterUpgrade() {
    let account = signedIn("free")
    XCTAssertFalse(account.isPro)
    XCTAssertNil(account.session?.grant)
    replies = [plan("pro")]
    account.refresh()
    XCTAssertTrue(account.isPro)
  }

  func testRevokedTokenSignsOut() {
    let account = signedIn()
    replies = [(401, "{}")]
    account.refresh()
    XCTAssertNil(account.session)
    XCTAssertFalse(account.isPro)
  }

  func testUnreachableServerKeepsProOnlyForAnHour() {
    let account = signedIn()
    account.refresh()
    XCTAssertTrue(account.isPro)
    clock += Account.trust + 1
    XCTAssertFalse(account.isPro)
  }

  func testLiveModeAnswerAndForeignVerifyPageAreRefused() {
    let account = make()
    replies = [start("https://evil.test/device")]
    account.signIn(deviceName: "Mac")
    XCTAssertTrue(opened.isEmpty)
    XCTAssertNil(account.pending)
    replies = [start(), (200, #"{"accessToken":"t"}"#), plan("pro", mode: "live")]
    account.signIn(deviceName: "Mac")
    XCTAssertFalse(account.isPro)
  }

  func testDeniedAndSignOut() {
    let account = make()
    replies = [start(), (403, "{}")]
    account.signIn(deviceName: "Mac")
    XCTAssertNil(account.session)
    XCTAssertNotNil(account.problem)
    let pro = signedIn()
    pro.signOut()
    XCTAssertFalse(pro.isPro)
    XCTAssertNil(make().session)
    XCTAssertEqual(sent.last?.url?.path, "/api/device/signout")
  }
}
