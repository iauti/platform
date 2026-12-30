# Hosting the manifest

The manifest is a static JSON file. Anything that serves HTTPS works; pick what you already have.
Validate it against [`spec/manifest.schema.json`](../spec/manifest.schema.json) before publishing.

| Where | Plugin | Notes |
|---|---|---|
| Your website (Vercel, Netlify, Astro `public/`) | `staticConfig({ url })` | Deploying the site publishes the manifest. Set a short cache (`max-age=300`). |
| GitHub | `staticConfig({ url: 'https://raw.githubusercontent.com/…/suitcase.json' })` | Git history = publish history and rollback. raw.githubusercontent caches ~5 min. |
| S3 / R2 / GCS | `staticConfig({ url })` | Set `Cache-Control`. |
| Supabase | `supabase(client)` | Row in `platform.manifests`; edit in the Table editor. |
| Firebase | `firebaseRemoteConfig(remoteConfig())` | One string parameter `platform_manifest` holding the JSON. |
| Inside the app | `bundledConfig(json)` | Offline default; add a remote source after it to override. |
| IAUTI Platform cloud | `platformCloud({ key })` | Dashboard with a rule editor, simulator, publish and rollback. |

## Rollout and rollback

- Bump `manifestVersion` on every publish. It travels with feedback reports and Sentry tags, so
  you can tell which rules a user saw.
- A rule can be rolled out gradually with `"rollout": 10`, then 50, then removed.
- Rolling back = publishing the previous file. Devices pick it up on the next launch or
  `ops.refresh()`.
- A kill switch for a broken build:

```json
{ "id": "kill-0.2.1", "when": { "version": { "eq": "0.2.1" } }, "outcome": "block",
  "message": { "en": { "title": "Please update", "body": "This version has a bug that can lose documents." } } }
```

## Before you raise `minimum`

1. The new version is live in **both** stores (or use per-platform minimums).
2. Its `minOs` is set, so users on older OS versions are not locked out with no way to update.
3. You tried the rule in a test build first: an allowlist rule with your own install hash, or
   `installSource: ["testflight"]`.
