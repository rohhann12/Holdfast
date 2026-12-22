import CryptoKit
import Foundation

public struct APIRequest {
  public let method: String
  public let path: String
  public let headers: [String: String]
  public let body: Data
  public init(method: String, path: String, headers: [String: String], body: Data) {
    self.method = method
    self.path = path
    self.headers = headers
    self.body = body
  }

  public static let maxBytes = 8192
  public enum ParseError: Error { case tooLarge, malformed }

  /// Returns nil while the request is still incomplete.
  public static func parse(_ data: Data) throws -> APIRequest? {
    if data.count > maxBytes { throw ParseError.tooLarge }
    guard let split = data.range(of: Data("\r\n\r\n".utf8)) else { return nil }
    guard let head = String(data: data[data.startIndex..<split.lowerBound], encoding: .utf8) else { throw ParseError.malformed }
    var lines = head.components(separatedBy: "\r\n")
    let first = lines.removeFirst().split(separator: " ")
    guard first.count == 3 else { throw ParseError.malformed }
    var headers: [String: String] = [:]
    for line in lines {
      guard let colon = line.firstIndex(of: ":") else { throw ParseError.malformed }
      headers[line[..<colon].lowercased()] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
    }
    let length = Int(headers["content-length"] ?? "0") ?? -1
    guard length >= 0, length <= maxBytes else { throw ParseError.malformed }
    let rest = data[split.upperBound...]
    if rest.count < length { return nil }
    return APIRequest(method: String(first[0]), path: String(first[1]), headers: headers, body: Data(rest.prefix(length)))
  }
}

public struct APIResponse {
  public let status: Int
  public let body: Data
  public let signature: String?

  public var wire: Data {
    var head = "HTTP/1.1 \(status) X\r\nContent-Type: application/json\r\nContent-Length: \(body.count)\r\nCache-Control: no-store\r\nConnection: close\r\n"
    if let signature { head += "X-Holdfast-Signature: \(signature)\r\n" }
    return Data((head + "\r\n").utf8) + body
  }
}

public enum Signer {
  public static func digest(_ data: Data) -> String { hex(SHA256.hash(data: data)) }
  public static func sign(_ message: String, key: String) -> String {
    hex(HMAC<SHA256>.authenticationCode(for: Data(message.utf8), using: SymmetricKey(data: Data(key.utf8))))
  }
  public static func verify(_ signature: String, message: String, key: String) -> Bool {
    let expected = Array(sign(message, key: key).utf8), given = Array(signature.utf8)
    guard expected.count == given.count else { return false }
    return zip(expected, given).reduce(UInt8(0)) { $0 | ($1.0 ^ $1.1) } == 0
  }
  public static func randomHex(bytes: Int) -> String {
    var generator = SystemRandomNumberGenerator()
    return hex((0..<bytes).map { _ in UInt8.random(in: .min ... .max, using: &generator) })
  }
  static func hex<S: Sequence>(_ bytes: S) -> String where S.Element == UInt8 {
    bytes.map { String(format: "%02x", $0) }.joined()
  }
}
