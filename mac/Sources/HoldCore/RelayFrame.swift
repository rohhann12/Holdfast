import Foundation

/// Turns one relay request frame into one response frame, contract v2.
public enum RelayFrame {
  private struct Request: Decodable {
    let type: String
    let reqId: String
    let method: String
    let path: String
    let headers: [String: String]
    let body: String
  }

  private struct Response: Encodable {
    var type = "response"
    let reqId: String
    let status: Int
    let signature: String?
    let body: String
  }

  public static func answer(_ text: String, with api: PhoneAPI) -> String? {
    guard let request = try? JSONDecoder().decode(Request.self, from: Data(text.utf8)),
      request.type == "request", request.body.utf8.count <= APIRequest.maxBytes
    else { return nil }
    let headers = Dictionary(request.headers.map { ($0.key.lowercased(), $0.value) }) { first, _ in first }
    let result = api.handle(APIRequest(method: request.method, path: request.path, headers: headers, body: Data(request.body.utf8)))
    let response = Response(reqId: request.reqId, status: result.status, signature: result.signature,
                            body: String(decoding: result.body, as: UTF8.self))
    return (try? JSONEncoder().encode(response)).map { String(decoding: $0, as: UTF8.self) }
  }

  /// An https origin with nothing after it.
  public static func relayURL(_ text: String) -> URL? {
    #if TEST_BUILD
    return origin(text, trustedLAN: ProcessInfo.processInfo.environment["HOLDFAST_TRUSTED_LAN"] == "1")
    #else
    return plainOrigin(text).flatMap { $0.scheme == "https" ? $0 : nil }
    #endif
  }

  private static func plainOrigin(_ text: String) -> URL? {
    guard let url = URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines)), url.host != nil,
      url.user == nil, url.query == nil, url.fragment == nil, url.path.isEmpty || url.path == "/"
    else { return nil }
    return url
  }

  #if TEST_BUILD
  /// Also allows plain http to this Mac and, with `trustedLAN`, to a private IPv4 address.
  public static func origin(_ text: String, trustedLAN: Bool) -> URL? {
    guard let url = plainOrigin(text), let host = url.host,
      url.scheme == "https" || (url.scheme == "http" && (["127.0.0.1", "localhost"].contains(host) || (trustedLAN && isPrivate(host))))
    else { return nil }
    return url
  }

  private static func isPrivate(_ host: String) -> Bool {
    let parts = host.split(separator: ".", omittingEmptySubsequences: false)
    let bytes = parts.compactMap { UInt8($0) }
    guard parts.count == 4, bytes.count == 4 else { return false }
    return bytes[0] == 10 || (bytes[0] == 172 && (16...31).contains(bytes[1])) || (bytes[0] == 192 && bytes[1] == 168)
  }

  /// Tells a test-mode relay whether remote control is unlocked. No payment is involved.
  public static func entitlementRequest(relay: URL, macId: String, token: String, unlocked: Bool) -> URLRequest {
    post(relay, "/v1/mac/\(macId)/test/entitlement", token: token, body: ["entitled": unlocked])
  }
  #endif

  /// Hands the relay the server-signed grant, or null to lock.
  public static func grantRequest(relay: URL, macId: String, token: String, grant: String?) -> URLRequest {
    post(relay, "/v1/mac/\(macId)/entitlement", token: token, body: ["grant": grant as Any? ?? NSNull()])
  }

  private static func post(_ relay: URL, _ path: String, token: String, body: [String: Any]) -> URLRequest {
    var parts = URLComponents(url: relay, resolvingAgainstBaseURL: false)!
    parts.path = path
    var request = URLRequest(url: parts.url!)
    request.httpMethod = "POST"
    request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try? JSONSerialization.data(withJSONObject: body)
    return request
  }

  public static func socketURL(relay: URL, macId: String) -> URL? {
    var parts = URLComponents(url: relay, resolvingAgainstBaseURL: false)
    parts?.scheme = relay.scheme == "http" ? "ws" : "wss"
    parts?.path = "/v1/mac/\(macId)/socket"
    return parts?.url
  }
}
