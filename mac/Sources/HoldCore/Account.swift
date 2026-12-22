import Foundation

/// The website account that decides Free or Pro (test mode, account-contract.md). Use from one thread only;
/// `send` and `later` must call back on that thread.
public final class Account {
  public struct Session: Codable, Equatable {
    public let origin: String
    public let token: String
    public var email: String
    public var plan: String
    public var grant: String?
    public var checked: Date
  }

  public struct Pending: Equatable {
    public let userCode: String
    public let verifyURL: URL
    let deviceCode: String
    let interval: TimeInterval
    let expires: Date
  }

  /// How long a Pro answer holds when the server cannot be reached.
  public static let trust: TimeInterval = 3600

  public typealias Send = (URLRequest, @escaping (Int, Data) -> Void) -> Void

  private let web: URL
  private let macId: String
  private let file: URL
  private let send: Send
  private let later: (TimeInterval, @escaping () -> Void) -> Void
  private let now: () -> Date
  private var attempt = 0

  public private(set) var session: Session?
  public private(set) var pending: Pending?
  public private(set) var problem: String?
  public var onChange: () -> Void = {}
  public var openBrowser: (URL) -> Void = { _ in }

  public init(web: URL, macId: String, file: URL, send: @escaping Send,
              later: @escaping (TimeInterval, @escaping () -> Void) -> Void, now: @escaping () -> Date = Date.init) {
    self.web = web
    self.macId = macId
    self.file = file
    self.send = send
    self.later = later
    self.now = now
    let saved = (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(Session.self, from: $0) }
    // A token is only ever sent back to the server that issued it.
    session = saved?.origin == web.absoluteString ? saved : nil
  }

  public var isPro: Bool {
    guard let session, session.plan == "pro" else { return false }
    return now().timeIntervalSince(session.checked) < Self.trust
  }

  public func signIn(deviceName: String) {
    attempt += 1
    let current = attempt
    pending = nil
    problem = nil
    onChange()
    send(request("POST", "/api/device/start", body: ["client": "mac", "deviceName": deviceName])) { [weak self] status, data in
      guard let self, current == self.attempt else { return }
      struct Start: Decodable {
        let deviceCode: String
        let userCode: String
        let verifyUrl: String
        let interval: Double
        let expiresIn: Double
      }
      guard status == 200, let start = try? JSONDecoder().decode(Start.self, from: data),
        let url = URL(string: start.verifyUrl), self.sameOrigin(url)
      else { return self.fail("The account server did not start a sign-in.") }
      self.pending = Pending(userCode: start.userCode, verifyURL: url, deviceCode: start.deviceCode,
                             interval: min(max(start.interval, 1), 30), expires: self.now().addingTimeInterval(start.expiresIn))
      self.onChange()
      self.openBrowser(url)
      self.poll(current)
    }
  }

  public func cancelSignIn() {
    attempt += 1
    pending = nil
    onChange()
  }

  private func poll(_ current: Int) {
    guard let waiting = pending, current == attempt else { return }
    later(waiting.interval) { [weak self] in
      guard let self, current == self.attempt else { return }
      guard self.now() < waiting.expires else { return self.fail("The sign-in expired. Try again.") }
      self.send(self.request("POST", "/api/device/token", body: ["deviceCode": waiting.deviceCode])) { status, data in
        guard current == self.attempt else { return }
        struct Token: Decodable { let accessToken: String }
        switch status {
        case 200:
          guard let token = try? JSONDecoder().decode(Token.self, from: data).accessToken else {
            return self.fail("The account server sent an unreadable reply.")
          }
          self.pending = nil
          self.session = Session(origin: self.web.absoluteString, token: token, email: "", plan: "free", grant: nil, checked: self.now())
          self.save()
          self.onChange()
          self.refresh()
        case 403: self.fail("Sign-in was denied in the browser.")
        case 410: self.fail("The sign-in expired. Try again.")
        default: self.poll(current)
        }
      }
    }
  }

  /// Also what "Restore" does: ask the server what this account has now.
  public func refresh() {
    guard let token = session?.token else { return }
    var query = URLComponents(url: web, resolvingAgainstBaseURL: false)!
    query.path = "/api/entitlement"
    query.queryItems = [URLQueryItem(name: "macId", value: macId)]
    var ask = URLRequest(url: query.url!)
    ask.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    send(ask) { [weak self] status, data in
      guard let self, self.session?.token == token else { return }
      struct Answer: Decodable {
        struct Owner: Decodable { let email: String }
        let account: Owner
        let plan: String
        let mode: String
        let grant: String?
      }
      // 401: signed out or removed on the website. 403: the token belongs to another Mac.
      if status == 401 || status == 403 {
        self.forget()
        return self.fail("You were signed out. Sign in again.")
      }
      if status == 409 { return self.fail("This account already has 5 Macs. Remove one on the website, then Restore.") }
      // Only test mode exists; anything else is not an answer this build understands.
      guard status == 200, let answer = try? JSONDecoder().decode(Answer.self, from: data), answer.mode == "test" else {
        return self.fail("Could not check your plan. Try Restore again.")
      }
      self.session?.email = answer.account.email
      self.session?.plan = answer.plan == "pro" ? "pro" : "free"
      self.session?.grant = answer.plan == "pro" ? answer.grant : nil
      self.session?.checked = self.now()
      self.problem = nil
      self.save()
      self.onChange()
    }
  }

  public func signOut() {
    attempt += 1
    guard let token = session?.token else { return }
    var goodbye = request("POST", "/api/device/signout", body: [:])
    goodbye.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    send(goodbye) { _, _ in }
    forget()
    problem = nil
    onChange()
  }

  private func forget() {
    session = nil
    try? FileManager.default.removeItem(at: file)
  }

  private func save() {
    guard let session, let data = try? JSONEncoder().encode(session) else { return }
    try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true,
                                             attributes: [.posixPermissions: 0o700])
    try? FileManager.default.removeItem(at: file)
    if !FileManager.default.createFile(atPath: file.path, contents: data, attributes: [.posixPermissions: 0o600]) {
      problem = "Could not save your sign-in on this Mac."
    }
  }

  private func fail(_ text: String) {
    pending = nil
    problem = text
    onChange()
  }

  private func sameOrigin(_ url: URL) -> Bool {
    url.scheme == web.scheme && url.host == web.host && url.port == web.port && url.user == nil
  }

  private func request(_ method: String, _ path: String, body: [String: String]) -> URLRequest {
    var parts = URLComponents(url: web, resolvingAgainstBaseURL: false)!
    parts.path = path
    var request = URLRequest(url: parts.url!)
    request.httpMethod = method
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try? JSONSerialization.data(withJSONObject: body, options: [.sortedKeys])
    return request
  }
}
