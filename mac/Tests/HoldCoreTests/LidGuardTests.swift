#if DEBUG
import XCTest

/// Runs the real guard process from a test build against a file standing in for the kernel's switch.
/// Never compiled for release, where the guard would reach the real one.
final class LidGuardTests: XCTestCase {
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  var log: URL { folder.appendingPathComponent("switch") }
  var marker: URL { folder.appendingPathComponent("lid-switch-on") }
  let process = Process(), input = Pipe(), output = Pipe()

  override func setUpWithError() throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    process.executableURL = Bundle(for: Self.self).bundleURL.deletingLastPathComponent().appendingPathComponent("Holdfast")
    process.arguments = ["--lid-guard"]
    process.environment = ["HOLDFAST_HOME": folder.path, "HOLDFAST_FAKE_LID": log.path]
    process.standardInput = input
    process.standardOutput = output
    _ = fcntl(input.fileHandleForWriting.fileDescriptor, F_SETFD, FD_CLOEXEC)
    try process.run()
  }

  override func tearDown() {
    if process.isRunning { process.terminate() }
    try? FileManager.default.removeItem(at: folder)
  }

  func keep(_ seconds: Int) throws {
    try input.fileHandleForWriting.write(contentsOf: Data("\(seconds)\n".utf8))
    XCTAssertEqual(String(decoding: output.fileHandleForReading.availableData, as: UTF8.self), "ok\n")
  }

  func assertOnThenOff(file: StaticString = #filePath, line: UInt = #line) throws {
    let values = try String(contentsOf: log, encoding: .utf8).split(separator: "\n").map { $0.prefix(1) }
    XCTAssertEqual(values, ["1", "0"], file: file, line: line)
    XCTAssertFalse(FileManager.default.fileExists(atPath: marker.path), file: file, line: line)
  }

  func testTurnsOffWhenTheAppGoesAway() throws {
    try keep(600)
    XCTAssertTrue(FileManager.default.fileExists(atPath: marker.path))
    try input.fileHandleForWriting.close()
    process.waitUntilExit()
    try assertOnThenOff()
  }

  func testTurnsOffAtTheEndOfTheSessionByItself() throws {
    try keep(1)
    process.waitUntilExit()
    try assertOnThenOff()
  }

  func testTurnsOffWhenAskedToQuit() throws {
    try keep(600)
    process.terminate()
    process.waitUntilExit()
    try assertOnThenOff()
  }
}
#endif
