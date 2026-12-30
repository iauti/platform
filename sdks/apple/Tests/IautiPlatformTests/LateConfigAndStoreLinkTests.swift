import Foundation
import Testing

@testable import IautiPlatform

/// Answers each load from a script: (delay, json). The last entry repeats.
final class ScriptedConfig: ConfigSource, PlatformPlugin, @unchecked Sendable {
  private let lock = NSLock()
  private var script: [(Double, String)]
  init(_ script: [(Double, String)]) { self.script = script }
  func load(info: AppInfo) async throws -> Data? {
    let (delay, json) = lock.withLock { script.count > 1 ? script.removeFirst() : script[0] }
    if delay > 0 { await stubbornSleep(delay) }
    return Data(json.utf8)
  }
  func asPlugin() -> Plugin { Plugin(name: "scripted-config", config: self) }
}

struct FakeListing: StoreListingSource, PlatformPlugin {
  let listing: StoreListing?
  var calls: Recorder<String>? = nil
  func listing(info: AppInfo) async throws -> StoreListing? {
    calls?.append(info.bundleId ?? "")
    return listing
  }
  func asPlugin() -> Plugin { Plugin(name: "fake-listing", storeVersion: self) }
}

/// A store source that only knows versions (no pages).
struct VersionOnlyStore: StoreVersionSource, PlatformPlugin {
  func latestVersion(info: AppInfo) async throws -> String? { "9.9.9" }
  func asPlugin() -> Plugin { Plugin(name: "version-only", storeVersion: self) }
}

func manifest(version: Int, storeUrl: String? = nil) -> String {
  let store = storeUrl.map { #", "storeUrl": "\#($0)""# } ?? ""
  return """
    { "schemaVersion": 1, "app": "test", "manifestVersion": \(version),
      "platforms": { "ios": { "latest": "1.2.0"\(store) } } }
    """
}

/// Waits (up to `seconds`) until `condition` holds.
@MainActor
func eventually(_ seconds: Double, _ condition: @MainActor () -> Bool) async -> Bool {
  let deadline = Date().addingTimeInterval(seconds)
  while Date() < deadline {
    if condition() { return true }
    try? await Task.sleep(nanoseconds: 50_000_000)
  }
  return condition()
}

@Suite("late config")
@MainActor
struct LateConfigTests {
  @Test func aManifestThatMissesTheBudgetIsAppliedWhenItArrives() async {
    let storage = MemoryStorage()
    let configs = Recorder<ConfigEvent>()
    let ops = makeOps(storage: storage)
      .use(SlowConfig(seconds: 2.2, json: manifest(version: 9)))
      .use(Plugin(name: "spy", hooks: Hooks(onConfig: { configs.append($0) })))
    var seen: [Int?] = []
    ops.onChange { seen.append($0.manifestVersion) }
    let began = Date()
    await ops.start()
    #expect(Date().timeIntervalSince(began) < 2.0)
    #expect(ops.state.started)
    #expect(ops.state.configOrigin == .none)
    #expect(ops.updates.current == .noManifest)

    #expect(await eventually(3) { ops.state.manifestVersion == 9 })
    #expect(ops.state.configOrigin == .network)
    #expect(ops.manifest?.manifestVersion == 9)
    #expect(ops.updates.current.outcome == .recommended)
    #expect(storage.get("platform.test.manifest")?.contains("\"manifestVersion\": 9") == true)
    #expect(configs.all.map(\.origin) == [.none, .network])
    #expect(configs.all.last?.manifestVersion == 9)
    #expect(seen.last == 9)
  }

  @Test func aLateManifestReplacesTheCachedOne() async {
    let storage = MemoryStorage(["platform.test.manifest": baseManifest])
    let ops = makeOps(storage: storage).use(SlowConfig(seconds: 2, json: manifest(version: 8)))
    await ops.start()
    #expect(ops.state.configOrigin == .cache)
    #expect(ops.state.manifestVersion == 7)
    #expect(await eventually(3) { ops.state.manifestVersion == 8 })
    #expect(ops.state.configOrigin == .network)
  }

  @Test func aLateManifestNeverOverwritesANewerLoad() async {
    let config = ScriptedConfig([(2, manifest(version: 5)), (0, manifest(version: 6))])
    let ops = makeOps().use(config)
    await ops.start()
    #expect(ops.state.manifestVersion == nil)
    await ops.refresh()
    #expect(ops.state.manifestVersion == 6)
    try? await Task.sleep(nanoseconds: 1_200_000_000)  // the first load lands now
    #expect(ops.state.manifestVersion == 6)
  }

  @Test func anInvalidLateManifestKeepsTheCache() async {
    let storage = MemoryStorage(["platform.test.manifest": baseManifest])
    let ops = makeOps(storage: storage).use(SlowConfig(seconds: 1.8, json: #"{"schemaVersion": 2}"#))
    await ops.start()
    try? await Task.sleep(nanoseconds: 800_000_000)
    #expect(ops.state.configOrigin == .cache)
    #expect(ops.state.manifestVersion == 7)
  }
}

@Suite("store link")
@MainActor
struct StoreLinkTests {
  @Test func theManifestStoreUrlIsPreferred() async {
    let lookups = Recorder<String>()
    let ops = makeOps()
      .use(DataConfig(json: manifest(version: 1, storeUrl: "https://apps.apple.com/app/id1")))
      .use(FakeListing(listing: StoreListing(version: "1.2.0", appStoreId: "42"), calls: lookups))
    await ops.start()
    #expect(ops.updates.storeURL?.absoluteString == "https://apps.apple.com/app/id1")
    let before = lookups.all.count
    #expect(await ops.updates.resolveStoreURL()?.absoluteString == "https://apps.apple.com/app/id1")
    #expect(lookups.all.count == before)
  }

  @Test func withoutAStoreUrlTheAppStoreIdFromTheLookupIsUsed() async {
    let ops = makeOps()
      .use(DataConfig(json: manifest(version: 1)))
      .use(FakeListing(listing: StoreListing(version: "1.2.0", appStoreId: "6836793095")))
    await ops.start()
    #expect(ops.updates.current.outcome == .recommended)
    #expect(ops.updates.current.storeUrl == nil)
    #if os(macOS)
      #expect(ops.updates.storeURL?.absoluteString == "https://apps.apple.com/app/id6836793095")
    #else
      #expect(ops.updates.storeURL?.absoluteString == "itms-apps://apps.apple.com/app/id6836793095")
    #endif
  }

  @Test func withNothingKnownItLooksTheAppUpByBundleId() async {
    let lookups = Recorder<String>()
    let ops = makeOps().use(DataConfig(json: manifest(version: 1))).use(VersionOnlyStore())
    ops.fallbackListingSource = FakeListing(
      listing: StoreListing(url: "https://apps.apple.com/us/app/test/id7?uo=4"), calls: lookups)
    await ops.start()
    #expect(ops.updates.storeURL == nil)
    #expect(await ops.updates.resolveStoreURL()?.absoluteString == "https://apps.apple.com/us/app/test/id7?uo=4")
    #expect(lookups.all == ["com.example.test"])
    // Remembered for the next tap.
    #expect(ops.updates.storeURL?.absoluteString == "https://apps.apple.com/us/app/test/id7?uo=4")
  }

  @Test func anAppTheStoreDoesNotKnowHasNoLink() async {
    let ops = makeOps().use(DataConfig(json: manifest(version: 1)))
    ops.fallbackListingSource = FakeListing(listing: nil)
    await ops.start()
    #expect(await ops.updates.resolveStoreURL() == nil)
  }

  @Test func iTunesLookupReadsTheIdAndPage() {
    let reply = #"""
      { "resultCount": 1, "results": [{ "version": "2.1.0", "trackId": 6836793095,
        "trackViewUrl": "https://apps.apple.com/at/app/suitcase/id6836793095?uo=4" }] }
      """#
    let listing = ITunesLookup.parse(Data(reply.utf8))
    #expect(listing?.version == "2.1.0")
    #expect(listing?.appStoreId == "6836793095")
    #expect(listing?.url == "https://apps.apple.com/at/app/suitcase/id6836793095?uo=4")
    #expect(ITunesLookup.parse(Data(#"{ "resultCount": 0, "results": [] }"#.utf8)) == nil)
  }

  @Test func listingLinkFallsBackToThePageWithoutANumericId() {
    #expect(StoreListing(appStoreId: "abc", url: "https://example.com/x").storeURL?.absoluteString == "https://example.com/x")
    #expect(StoreListing().storeURL == nil)
  }
}
