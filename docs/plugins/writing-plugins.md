# Writing a plugin

A plugin is a plain object: a name, the plugin API version, and any of four things — ports it
fills, facts, report context, hooks. No base class, no registration step.

```ts
import { definePlugin, retryable } from '@iauti/platform';

export const myPlugin = definePlugin({
  name: 'my-plugin',              // shown in errors; also the sink name if it provides one
  // apiVersion: 1                // definePlugin fills in the version this SDK speaks
  provides: { /* ports */ },
  facts: async () => ({ /* values rules can target */ }),
  context: async () => ({ /* report context, shown to the user */ }),
  hooks: { /* onUpdateOutcome, onReportSent, … */ },
});
```

Plugins are usually factories so the app passes its own clients:

```ts
export function linearSink(options: { apiKey: string; teamId: string }) {
  return definePlugin({ name: 'linear', provides: { feedbackSink: { … } } });
}
```

## The rules a plugin must keep

1. **Never block launch.** Your `load`, `facts` and `context` run under timeouts (1.5 s / 300 ms);
   when they run out, the SDK moves on without you. Do slow work lazily.
2. **Throw, don't swallow, in ports.** The runtime catches, logs through `onError`, and falls back.
   For sinks, throw `retryable(error)` for temporary failures (network, 5xx, 429) — the report
   stays queued — and a plain error for permanent ones (4xx, validation).
3. **Be idempotent.** A report can arrive twice after a retry. Use `report.id` as the key.
4. **Send only what the user saw.** A sink sends the report it was given. Anything extra you want in
   it goes through `context()`, which the user sees in the preview.
5. **Hooks are observers.** They cannot change outcomes, they receive ids and outcomes (never report
   text), and an exception in one is ignored.
6. **No hard dependencies on vendor SDKs.** Accept the app's client and type it structurally (the
   few methods you call). The app keeps its own version, and your plugin works with web and
   React Native flavours of the same vendor.

## Examples

### A config source: a manifest from your API

```ts
export function apiConfig(baseUrl: string) {
  return definePlugin({
    name: 'my-api-config',
    provides: {
      configSource: {
        name: 'my-api-config',
        async load(info) {
          const res = await fetch(`${baseUrl}/manifest/${info.app}?platform=${info.platform}`);
          if (res.status === 404) return null;              // "no manifest" → outcome none
          if (!res.ok) throw new Error(`HTTP ${res.status}`); // → cached manifest is used
          return res.json();                                  // object or JSON text
        },
      },
    },
  });
}
```

### A feedback sink: Discord webhook

```ts
export function discordSink(webhookUrl: string) {
  return definePlugin({
    name: 'discord',
    provides: {
      feedbackSink: {
        name: 'discord',
        acceptsAttachments: false,            // the SDK strips screenshots for this sink
        async submit(report) {
          const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              content: `**${report.kind}** · ${report.app.id} ${report.app.version}\n${report.message}`,
            }),
          }).catch((e) => { throw retryable(e); });
          if (res.status >= 500 || res.status === 429) throw retryable(new Error(`HTTP ${res.status}`));
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
        },
      },
    },
  });
}
```

Put it after your main sink to mirror reports there: `.use(supabase(client)).use(discordSink(url))`.

### Facts: RevenueCat

```ts
import Purchases from 'react-native-purchases';

export const revenuecatFacts = definePlugin({
  name: 'revenuecat-facts',
  async facts() {
    const info = await Purchases.getCustomerInfo();
    return { plan: info.entitlements.active.premium ? 'premium' : 'free' };
  },
});
```

Rules can then say `{ "facts": [{ "fact": "plan", "eq": "premium" }] }`.

### Hooks: analytics

```ts
export function mixpanelHooks(mixpanel: { track(event: string, props?: object): void }) {
  return definePlugin({
    name: 'mixpanel',
    hooks: {
      onUpdateOutcome: (r) => mixpanel.track('platform_update', { outcome: r.outcome, rule: r.ruleId }),
      onReportSent: (e) => e.primary && mixpanel.track('platform_feedback_sent'),
      onReviewMoment: (e) => mixpanel.track('platform_review_moment', { moment: e.moment, shown: e.shown }),
    },
  });
}
```

### Context: the current screen

```ts
export function screenContext(getRoute: () => string) {
  return definePlugin({ name: 'screen', context: () => ({ screen: getRoute() }) });
}
```

## Testing a plugin

Run it in a real client with the in-memory pieces from `@iauti/platform`:

```ts
import { createPlatform, memoryPlatform, bundledConfig, feedback } from '@iauti/platform';

const ops = createPlatform({ app: 'test' })
  .use(memoryPlatform({ platform: 'ios', version: '1.0.0' }))
  .use(discordSink('https://…'))
  .with(feedback());
await ops.start();
expect((await ops.feedback.submit({ message: 'hi' })).status).toBe('sent');
```

Check at least: the happy path, a retryable failure ends `queued`, a permanent one ends `failed`,
and the same report submitted twice does no harm.

## Publishing

- Name it `platform-plugin-<thing>` (or `@you/platform-plugin-<thing>`), with `@iauti/platform` as a
  **peer** dependency.
- Say which ports it provides and which vendor SDK versions you tested in the README.
- `apiVersion` protects users: an SDK refuses a plugin built for a newer plugin API instead of
  half-working.

## Native plugins

The same ports exist in Swift and Kotlin with the same names — see [iOS](../ios.md) and
[Android](../android.md). Native SDKs expose `ConfigSource`, `FeedbackSink`, `StoreVersionSource`,
`ReviewPresenter`, storage, facts, report context and hooks, plus `ShakeSource` and `ErrorSource`
for the feedback prompt (spec §9.1).
