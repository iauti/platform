# Releasing

## npm (the TypeScript packages)

`@iauti/platform`, `@iauti/platform-react-native`, `@iauti/platform-cloud`,
`@iauti/platform-sentry`, `@iauti/platform-firebase` and `@iauti/platform-supabase` are one
**fixed** [changesets](https://changesets.dev) group: they always share a version. The dashboard,
`@iauti/platform-editor` and `@iauti/platform-theme` are private and never published.

1. With a change to a published package, add a changeset: `pnpm changeset` (pick the bump, write
   one or two sentences for the changelog) and commit the file with the change.
2. On push to main, the **Release** workflow opens or updates the `chore: release packages` PR:
   versions bumped in lockstep, `CHANGELOG.md` written per package.
3. Merge that PR when you want to release. Merging does not publish.
4. Run **Release** by hand on main (Actions → Release → Run workflow, or
   `gh workflow run release.yml --ref main`). In the `npm` environment it runs the checks and
   `pnpm pack:check`, publishes every version not on npm yet with npm trusted publishing (OIDC,
   no token; npm adds provenance), tags `<package>@<version>` and creates the GitHub Releases.

`pnpm pack:check` (also in CI) packs each package exactly as it is published, installs the
tarballs into a clean npm project and checks manifests, files, exports and that no `workspace:`
or `catalog:` specifier is left.

### First publish of a new package

Trusted publishing can only be configured for a package that exists, so the first version of a
package is published by hand, with the owner's security key, and then trusted:

```bash
npm install --global npm@11
npm login --auth-type=web
./scripts/bootstrap-npm.sh --dry-run   # what it will do
./scripts/bootstrap-npm.sh             # publish + npm trust, one package at a time; resumable
```

A new package's first publish is staged on npm for a few minutes (`0.0.0-stage`); the script
waits for it. Add a new public package to `PACKAGES` in the script, the `fixed` group in
`.changeset/config.json` and `PUBLIC_PACKAGES` in `scripts/pack-check.mjs`.

## Swift, CocoaPods, Android

Swift Package Manager reads the root `Package.swift` (sources in `sdks/apple`) and resolves
versions from `v<semver>` git tags, which the npm release does not create: tag `vX.Y.Z` by hand
for a Swift release. CocoaPods trunk is read-only, so `IautiPlatform.podspec` is used with
`:git`. The Android modules are Maven Central-ready but not published yet.
