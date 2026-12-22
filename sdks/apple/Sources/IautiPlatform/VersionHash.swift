import CryptoKit
import Foundation

/// Version comparison as defined in spec §4. Returns -1, 0 or 1.
public func compareVersions(_ a: String, _ b: String) -> Int {
  let (coreA, preA) = splitVersion(a)
  let (coreB, preB) = splitVersion(b)
  for i in 0..<max(coreA.count, coreB.count) {
    let x = i < coreA.count ? coreA[i] : 0
    let y = i < coreB.count ? coreB[i] : 0
    if x != y { return x < y ? -1 : 1 }
  }
  if preA == preB { return 0 }
  guard let preA else { return 1 }
  guard let preB else { return -1 }
  // Plain string comparison by UTF-16 code units, as JavaScript does.
  return Array(preA.utf16).lexicographicallyPrecedes(Array(preB.utf16)) ? -1 : 1
}

private func splitVersion(_ version: String) -> ([Double], String?) {
  var trimmed = version.trimmingCharacters(in: .whitespacesAndNewlines)
  if trimmed.first == "v" || trimmed.first == "V" { trimmed.removeFirst() }
  let core: Substring
  let pre: String?
  if let dash = trimmed.firstIndex(of: "-") {
    core = trimmed[..<dash]
    pre = String(trimmed[trimmed.index(after: dash)...])
  } else {
    core = trimmed[...]
    pre = nil
  }
  let parts = core.split(separator: ".", omittingEmptySubsequences: false).map { part -> Double in
    guard !part.isEmpty, part.allSatisfy({ $0.isASCII && $0.isNumber }) else { return 0 }
    return Double(part) ?? 0
  }
  return (parts, pre)
}

/// FNV-1a 32-bit over UTF-8 bytes (spec §5).
public func fnv1a32(_ input: String) -> UInt32 {
  var hash: UInt32 = 0x811C_9DC5
  for byte in input.utf8 {
    hash ^= UInt32(byte)
    hash = hash &* 0x0100_0193
  }
  return hash
}

/// The rollout bucket of an install for one rule, notice or moment: 0 … 9999.
public func rolloutBucket(_ key: String, _ installId: String) -> Int {
  Int(fnv1a32("\(key):\(installId)") % 10000)
}

/// Whether an install falls inside a rollout percentage (0 … 100, two decimals).
public func inRollout(_ key: String, _ installId: String?, _ rollout: Double) -> Bool {
  let threshold = (rollout * 100).rounded(.toNearestOrAwayFromZero)
  if threshold >= 10000 { return true }
  guard let installId, !installId.isEmpty, threshold > 0 else { return false }
  return Double(rolloutBucket(key, installId)) < threshold
}

/// SHA-256 as lowercase hex.
public func sha256Hex(_ input: String) -> String {
  SHA256.hash(data: Data(input.utf8)).map { String(format: "%02x", $0) }.joined()
}
