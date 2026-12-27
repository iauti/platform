# Concepts

## The manifest

One JSON document per app holds every decision: minimum and latest versions per platform, ordered
rules, notices, feedback settings and review moments. The app reads it on launch, evaluates it
**on the device** with a pure function, and caches it. The full format is in the
[spec](../spec/README.md); [hosting.md](hosting.md) shows where to put it.

Reading the manifest sends nothing about the user. Everything personal (version, region, plan)
stays on the device and is only compared against the rules there.

## Outcomes

| Outcome | Meaning | Typical UI |
|---|---|---|
| `none` | nothing to do | nothing |
| `notice` | show the rule's message | banner |
| `recommended` | an update is available | dismissible banner or sheet, "Later" hides it until its rule, target or text changes |
| `required` | must update to continue | full-screen, only "Update" |
| `block` | this build must not be used (kill switch) | full-screen, even when no update is installable |

Evaluation order: exempt versions → **first matching rule** → otherwise minimum / latest. The
minimum is a floor no rule can soften. `required` and `recommended` turn into `none` when the user
already has the target, when their OS cannot install it (`minOs`), or when the store does not serve
it yet. `block` is never softened.

## Rules and facts

A rule's `when` can test platform, version, build, OS version, region, install source
(`appstore`, `testflight`, `play`, `sideload`, `dev`), a percentage rollout, an allowlist of hashed
install ids, a time window, and **facts**.

Facts are values the app or a plugin knows: `plan: "premium"`, `documents: 120`. They are collected
before evaluation (300 ms budget per plugin) so the rules stay a pure function:

```ts
ops.setFacts({ plan: 'premium' });
// manifest: { "when": { "facts": [{ "fact": "plan", "eq": "premium" }] }, … }
```

Rollouts are deterministic: an install's bucket for a rule is
`fnv1a32(ruleId + ":" + installId) mod 10000`, so the same install stays in or out of a rollout,
and different rules sample different installs.

## Modules and plugins

**Modules** are features you add with `.with()`: `updates()`, `notices()`, `feedback()`,
`review()`, `board()`. Native SDKs build them in.

**Plugins** are what the modules run on, added with `.use()`. A plugin can:

1. **fill a port** — the platform, the config source, the store version source, feedback sinks,
   the attachment store, the thread source, the board source, the review presenter;
2. **add facts** for rules;
3. **add report context** (shown to the user before sending);
4. **listen to hooks** (`onUpdateOutcome`, `onReportSent`, …).

Single ports take the **last** plugin that provides them, so you can put IAUTI Platform defaults first and
override one piece later. Feedback sinks **add up**: the first is the primary (it decides
"sent"), the others are mirrors, tried as well.

A module that needs a port fails at `start()` with `PlatformSetupError` if no plugin provides it
(`feedback()` without any sink). That is the only way `start()` rejects.

## Failing open

- `start()` waits at most 1.5 s for the config source, then goes on with the cached manifest.
- A throwing plugin, hook, facts provider or store lookup is logged (`onError`) and skipped.
- No manifest → outcome `none`. A manifest with an unknown `schemaVersion` counts as no manifest.
- Malformed rules or notices are dropped; the rest of the manifest is kept.

## Feedback and privacy

- `feedback.preview(draft)` returns **exactly** what the sinks receive. Show it before sending.
- Plugin context (a Sentry event id, the screen) is part of the preview, not added afterwards.
- Hooks get ids and outcomes, never the text of a report.
- After an error, `feedback.reportError(error, { eventId })` may raise an error prompt
  (`feedback.prompt$`) when the manifest sets `feedback.onError`: at most one per 5 minutes
  (`feedback({ errorCooldownMs })`). It keeps only the error's type (`TypeError`) and the event id,
  never the message or stack. A report sent while the prompt is up carries `trigger`, `error.name`
  and `sentry.event` in its context, visible in the preview like the rest. Swift
  (`ops.feedback.reportError`, `ops.state.feedbackPrompt`) and Kotlin (`feedback.reportError`,
  `feedback.prompt`) follow the same rules (spec §9.1, `conformance/feedback-prompt.json`).
- **Triggers** (spec §9.1). `feedback.triggers` sets, per trigger (`shake`, `error`,
  `screenshot`, the last one being a system screenshot), what happens:

  ```json
  "feedback": {
    "enabled": true,
    "triggers": {
      "shake": { "action": "form", "screenshot": "attach", "userCanDisable": true },
      "error": { "action": "ask", "kind": "bug" },
      "screenshot": { "action": "ask", "screenshot": "attach" }
    }
  }
  ```

  `action` is `ask` (a prompt first, the default), `form` (open the form straight away) or `off`.
  `screenshot` is `attach` (the screen is captured when the trigger fires and is attached; the user
  can remove it), `offer` (the form offers one, the default) or `off`. `kind` picks the form's
  first kind. The old booleans still work: `shake: true` and `onError: true` mean `ask`, and a
  listed trigger wins over its boolean. `feedback.screenshot: false` turns every screenshot off.
- **The user's switch.** With `userCanDisable`, the form shows a switch for that trigger. The
  choice is kept on the device (`feedback.triggersOff`), never sent. The manifest's `off` always
  wins; without `userCanDisable` the switch is ignored. A captured screenshot stays on the device
  until the user taps Send.
- The install id is random per install; rules only ever see its SHA-256. Board votes use the hash.
- Reports wait in an on-device queue when the sink is unreachable and are retried with backoff
  (30 s doubling to 6 h, 20 attempts). The report id is the idempotency key, so sinks must accept
  the same report twice.

## Review moments

Call `review.moment('export_done')` right after the user did something worthwhile. The manifest
decides whether the store prompt shows (sessions, days since install, once per version, cooldown,
yearly cap). Never ask "Do you like the app?" first — Google Play forbids it, and the stores cap
how often the prompt appears anyway. No prompt while an update is required.
