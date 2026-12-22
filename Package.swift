// swift-tools-version: 6.0
// The AppOps Swift SDK. Sources live in sdks/apple; this file sits at the repo root so the
// repository can be added as a Swift package straight from git.
import PackageDescription

let package = Package(
  name: "AppOps",
  platforms: [.iOS(.v15), .macOS(.v12), .tvOS(.v15)],
  products: [
    .library(name: "AppOps", targets: ["AppOps"]),
    .library(name: "AppOpsReview", targets: ["AppOpsReview"]),
    .library(name: "AppOpsSentry", targets: ["AppOpsSentry"]),
  ],
  targets: [
    .target(
      name: "AppOps",
      path: "sdks/apple/Sources/AppOps",
      resources: [.copy("PrivacyInfo.xcprivacy")]
    ),
    .target(
      name: "AppOpsReview",
      dependencies: ["AppOps"],
      path: "sdks/apple/Sources/AppOpsReview"
    ),
    .target(
      name: "AppOpsSentry",
      dependencies: ["AppOps"],
      path: "sdks/apple/Sources/AppOpsSentry"
    ),
    .testTarget(
      name: "AppOpsTests",
      dependencies: ["AppOps", "AppOpsSentry"],
      path: "sdks/apple/Tests/AppOpsTests"
    ),
  ],
  swiftLanguageModes: [.v6]
)
