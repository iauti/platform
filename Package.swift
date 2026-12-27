// swift-tools-version: 6.0
// The IAUTI Platform Swift SDK. Sources live in sdks/apple; this file sits at the repo root so the
// repository can be added as a Swift package straight from git.
import PackageDescription

let package = Package(
  name: "IautiPlatform",
  defaultLocalization: "en",
  platforms: [.iOS(.v15), .macOS(.v12), .tvOS(.v15)],
  products: [
    .library(name: "IautiPlatform", targets: ["IautiPlatform"]),
    .library(name: "IautiPlatformCloud", targets: ["IautiPlatformCloud"]),
    .library(name: "IautiPlatformReview", targets: ["IautiPlatformReview"]),
    .library(name: "IautiPlatformSentry", targets: ["IautiPlatformSentry"]),
    .library(name: "IautiPlatformUI", targets: ["IautiPlatformUI"]),
  ],
  targets: [
    .target(
      name: "IautiPlatform",
      path: "sdks/apple/Sources/IautiPlatform",
      resources: [.copy("PrivacyInfo.xcprivacy")]
    ),
    .target(
      name: "IautiPlatformCloud",
      dependencies: ["IautiPlatform"],
      path: "sdks/apple/Sources/IautiPlatformCloud"
    ),
    .target(
      name: "IautiPlatformReview",
      dependencies: ["IautiPlatform"],
      path: "sdks/apple/Sources/IautiPlatformReview"
    ),
    .target(
      name: "IautiPlatformSentry",
      dependencies: ["IautiPlatform"],
      path: "sdks/apple/Sources/IautiPlatformSentry"
    ),
    .target(
      name: "IautiPlatformUI",
      dependencies: ["IautiPlatform"],
      path: "sdks/apple/Sources/IautiPlatformUI",
      resources: [.process("Resources")]
    ),
    .testTarget(
      name: "IautiPlatformUITests",
      dependencies: ["IautiPlatform", "IautiPlatformUI"],
      path: "sdks/apple/Tests/IautiPlatformUITests"
    ),
    .testTarget(
      name: "IautiPlatformCloudTests",
      dependencies: ["IautiPlatform", "IautiPlatformCloud"],
      path: "sdks/apple/Tests/IautiPlatformCloudTests"
    ),
    .testTarget(
      name: "IautiPlatformTests",
      dependencies: ["IautiPlatform", "IautiPlatformSentry"],
      path: "sdks/apple/Tests/IautiPlatformTests"
    ),
  ],
  swiftLanguageModes: [.v6]
)
