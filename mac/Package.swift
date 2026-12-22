// swift-tools-version:5.9
import PackageDescription

// Debug builds and tests carry the test unlock, address overrides and --headless. Release builds have none of it.
let testBuild: [SwiftSetting] = [.define("TEST_BUILD", .when(configuration: .debug))]

let package = Package(
  name: "Holdfast",
  platforms: [.macOS(.v13)],
  targets: [
    .target(name: "HoldCore", swiftSettings: testBuild),
    .executableTarget(name: "Holdfast", dependencies: ["HoldCore"], swiftSettings: testBuild),
    .testTarget(name: "HoldCoreTests", dependencies: ["HoldCore"]),
  ]
)
