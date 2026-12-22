# @iauti/platform-cloud

Connects the IAUTI Platform SDK to IAUTI Platform Cloud or a [self-hosted IAUTI Platform server](../../docs/self-hosting.md)
with one public project key: the manifest, feedback reports, reply threads and install check-ins
(`identify`).

```ts
createPlatform({ app: 'my-app' })
  .use(reactNativePlatform())
  .use(platformCloud({ key: 'ipk_…' }))
```

Docs: [docs/cloud.md](../../docs/cloud.md).
