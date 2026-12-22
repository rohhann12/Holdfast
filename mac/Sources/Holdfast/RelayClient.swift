import Foundation

/// The Mac's outbound connection to the relay. Used from the main queue only.
final class RelayClient {
  private let url: URL
  private let token: String
  private let answer: (String) -> String?
  private let onState: (String, Bool) -> Void
  private let session = URLSession(configuration: .ephemeral, delegate: nil, delegateQueue: .main)
  private var task: URLSessionWebSocketTask?
  private var timer: Timer?
  private var heard = Date()
  private var delay = 1.0
  private var stopped = false
  private var online = false
  /// Runs once per connection, after the relay first answers.
  var onOnline: () -> Void = {}

  init(url: URL, token: String, answer: @escaping (String) -> String?, onState: @escaping (String, Bool) -> Void) {
    self.url = url
    self.token = token
    self.answer = answer
    self.onState = onState
  }

  func start() {
    stopped = false
    connect()
    let timer = Timer(timeInterval: 25, repeats: true) { [weak self] _ in self?.ping() }
    RunLoop.main.add(timer, forMode: .common)
    self.timer = timer
  }

  func stop() {
    stopped = true
    timer?.invalidate()
    task?.cancel(with: .goingAway, reason: nil)
    task = nil
    session.invalidateAndCancel()
  }

  /// Says goodbye before the Mac sleeps, so the relay does not wait for a silent one. Comes back as soon as it runs again.
  func pauseForSleep() {
    guard !stopped, let task else { return }
    self.task = nil
    online = false
    task.cancel(with: .goingAway, reason: nil)
    onState("Asleep", false)
    DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in self?.resume() }
  }

  func resume() {
    if task == nil { connect() }
  }

  private func connect() {
    guard !stopped else { return }
    var request = URLRequest(url: url)
    request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    let task = session.webSocketTask(with: request)
    task.maximumMessageSize = 32_768
    self.task = task
    heard = Date()
    online = false
    onState("Connecting", false)
    task.resume()
    receive(task)
    task.send(.string("ping")) { _ in }
  }

  private func ping() {
    guard let task else { return }
    if Date().timeIntervalSince(heard) > 60 { return retry(task) }
    task.send(.string("ping")) { _ in }
  }

  private func receive(_ task: URLSessionWebSocketTask) {
    task.receive { [weak self] result in
      guard let self, task === self.task else { return }
      guard case .success(let message) = result else { return self.retry(task) }
      self.heard = Date()
      self.delay = 1
      self.onState("Connected", true)
      if !self.online {
        self.online = true
        self.onOnline()
      }
      if case .string(let text) = message, text != "pong", let reply = self.answer(text) {
        task.send(.string(reply)) { _ in }
      }
      self.receive(task)
    }
  }

  private func retry(_ failed: URLSessionWebSocketTask) {
    guard failed === task, !stopped else { return }
    failed.cancel()
    task = nil
    onState("Not connected, trying again", false)
    DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
      guard let self, self.task == nil else { return }
      self.connect()
    }
    delay = min(delay * 2, 30)
  }
}
