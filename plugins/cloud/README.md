# @appops/plugin-cloud

Connects the AppOps SDK to AppOps Cloud or a [self-hosted AppOps server](../../docs/self-hosting.md)
with one public project key: the manifest, feedback reports, reply threads and install check-ins
(`identify`).

```ts
createAppOps({ app: 'my-app' })
  .use(reactNativePlatform())
  .use(appOpsCloud({ key: 'aop_…' }))
```

Docs: [docs/cloud.md](../../docs/cloud.md).
