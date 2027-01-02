# IAUTI Platform spec

The contract every IAUTI Platform SDK implements: the manifest format, the rule semantics, the hashing used
for rollouts, and the shapes plugins exchange. **The SDKs are implementations of this document.**
When an SDK and this document disagree, the SDK is wrong.

- [`manifest.schema.json`](manifest.schema.json) — JSON Schema (draft 2020-12) of manifest v1.
- [`conformance/`](conformance) — input → expected output cases. Every SDK runs all of them in CI.

## 1. Manifest

One JSON document per app, read on every launch from wherever the app's `ConfigSource` plugin
points: the IAUTI Platform CDN, a static URL, Firebase Remote Config, a Supabase bucket, a file in the
bundle. Reading it sends nothing about the user.

```jsonc
{
  "schemaVersion": 1,
  "app": "suitcase",
  "manifestVersion": 7,                       // increases on every publish
  "publishedAt": "2026-12-22T10:00:00Z",
  "platforms": {
    "ios": {
      "minimum": "0.1.0",                     // below → required
      "latest": "0.2.0",                      // below → recommended
      "minOs": "16.0",                        // the OS `latest` needs
      "storeUrl": "https://apps.apple.com/app/id6836793095",
      "skip": ["0.1.9"],                      // never recommend an update to users on these
      "exempt": ["0.0.1"],                    // never any outcome on these (internal builds)
      "message": { "en": { "title": "Update available", "body": "…" } }
    },
    "android": { "minimum": "0.3.0", "latest": "0.3.0" }
  },
  "rules": [                                  // ordered, first match wins
    {
      "id": "kill-0.1.4",
      "when": { "platform": "ios", "version": { "eq": "0.1.4" } },
      "outcome": "block",
      "message": { "en": { "title": "This version is broken", "body": "Please update." } }
    },
    {
      "id": "nudge-half",
      "when": { "version": { "lt": "0.2.0" }, "rollout": 50 },
      "outcome": "recommended",
      "target": "0.2.0"
    }
  ],
  "notices": [
    { "id": "maintenance-dec", "when": { "window": { "until": "2026-12-24T00:00:00Z" } },
      "style": "banner", "dismissible": true,
      "text": { "en": { "title": "Sync is paused tonight", "body": "Back by 8:00." } } }
  ],
  "feedback": { "enabled": true, "screenshot": true, "email": "optional",
                "triggers": { "shake": { "action": "form", "screenshot": "attach", "userCanDisable": true } } },
  "review": {
    "cooldownDays": 120, "maxPerYear": 3,
    "moments": [{ "id": "export_done", "minSessions": 3, "minDaysSinceInstall": 2 }]
  }
}
```

Readers are **lenient**: an unknown key is ignored, a malformed rule, notice or review moment is
dropped and the rest kept, and a manifest whose `schemaVersion` is not `1` is treated as absent
(fail open). A `when` whose **known** keys have the wrong type (`"version": "1.0"` instead of
`{ "eq": "1.0" }`, `"rollout": "50"`) makes its entry malformed: it is dropped, never read as "no
condition", which would match everyone. A malformed `feedback.when` turns feedback off.

## 2. Context and facts

The SDK builds the **context** from the device:

| Field | Type | Notes |
|---|---|---|
| `platform` | string | `ios`, `android`, `macos`, `web`, … |
| `version` | string | marketing version, `1.4.2` |
| `build` | integer? | build number |
| `osVersion` | string? | `17.4`, `14` |
| `region` | string? | ISO 3166-1 alpha-2, upper case |
| `locale` | string? | BCP 47, `de-AT` |
| `installSource` | string? | `appstore`, `testflight`, `play`, `sideload`, `dev`, `unknown` |
| `installId` | string? | random per install, never leaves the device in plain form |
| `installHash` | string? | lowercase hex SHA-256 of `installId` |
| `now` | ISO 8601 | |

**Facts** are extra values plugins or the app supply (`plan: "pro"`, `trial: true`). They are
collected *before* evaluation so evaluation stays a pure function.

## 3. Conditions (`when`)

Every key present must match (AND). A condition on a context value the device does not have
**does not match** (a `region` rule never matches a device with no region).

| Key | Matches when |
|---|---|
| `platform` | string or list contains `context.platform` |
| `version`, `os` | version range (below) holds for `context.version` / `context.osVersion` |
| `build` | numeric range holds for `context.build` |
| `installSource`, `region` | list contains the context value (region compared upper case) |
| `rollout` | `bucket(key, installId) < round(rollout × 100)`; see §5. No `installId` → matches only if `rollout ≥ 100` |
| `installAllowlist` | list (lowercase hex SHA-256) contains `context.installHash` |
| `window` | `from ≤ now < until` (either side optional) |
| `facts` | every fact condition holds |

Version range: `{ "eq", "ne", "lt", "lte", "gt", "gte", "in": [] }`, all present keys must hold.
Numeric range: the same keys with numbers. Fact condition:
`{ "fact": "plan", "eq" | "ne" | "in" | "lt" | "lte" | "gt" | "gte" | "exists" }`; a missing fact
matches only `exists: false` and `ne`.

## 4. Versions

Split on the first `-` into core and pre-release. Core is dot-separated integers; missing parts
are `0` (`1.2` = `1.2.0`); a non-numeric part counts as `0`. Compare core part by part. If cores
are equal, a version **with** a pre-release is lower than one without; two pre-releases compare as
plain strings. Leading `v` is ignored.

## 5. Rollout bucket

```
key    = rule.id (or notice.id, moment.id)
hash   = FNV-1a 32-bit over the UTF-8 bytes of  key + ":" + installId
bucket = hash mod 10000                         // 0 … 9999
in     = bucket < round(rollout × 100)          // rollout 12.5 → 1250
```

FNV-1a 32: offset basis `0x811C9DC5`, prime `0x01000193`, `hash = (hash XOR byte) × prime mod 2³²`.
Keying by rule id means one install is in the first 10 % of one rollout and not necessarily of
another.

## 6. Update outcome

Outcomes by severity: `none` (0) < `notice` (1) < `recommended` (2) < `required` (3) < `block` (4).

```
p = platforms[context.platform]                         (may be absent)
1. version ∈ p.exempt                                   → none   "exempt"
2. first rule whose `when` matches                      → its outcome, reason "rule", ruleId,
                                                          target = rule.target ?? p.latest
3. else, no rule matched:
     p.minimum and version < p.minimum                  → required    "below_minimum"
     p.latest  and version < p.latest
               and version ∉ p.skip                     → recommended "below_latest"
     otherwise                                          → none        "up_to_date"
     target = p.latest ?? p.minimum
4. floor: a rule outcome weaker than required while
   version < p.minimum                                  → required "below_minimum" (ruleId dropped)
5. for required / recommended only:
     target and version ≥ target                        → none "up_to_date"
     p.minOs and osVersion < p.minOs                    → none "os_unsupported"
     storeVersion known and storeVersion < target       → none "store_not_ready"
6. result = { outcome, reason, ruleId?, target?, storeUrl: p.storeUrl, message, format, image }
   message = rule.message ?? p.message (for rule outcomes); p.message for baseline outcomes;
   format = the format of whichever entry gave the message (§10)
   image   = rule.image ?? p.image (for rule outcomes); p.image for baseline outcomes other
             than none; only an `https://` URL counts, anything else is left out
```

`block` is never softened by steps 4–5: a killed build stays killed even when the store or the OS
cannot offer the fix. `storeVersion` is optional input (the `StoreVersionSource` port); when the
lookup fails it is unknown and step 5's store check is skipped.

`no_platform` is returned (`none`) when there is neither a platform entry nor a matching rule.

### 6.0 The update screen

What the ready-made prompt of every SDK shows (React Native `<UpdatePrompt />`, SwiftUI
`.platformUpdatePrompt(ops)`, Compose `PlatformUpdatePrompt(ops)`):

- **Image**: the result's `image` (a URL), else the image the app passes in code, else none. It sits
  above the title, at most 180 points high, scaled to fit, never cropped. It loads in the
  background: the prompt shows at once without it, and a failed load leaves it out. The image is
  decoration: the prompt never waits for it and it is hidden from screen readers.
- **Title, body, button**: the message's text for the locale (§10). When the message gives neither
  a title nor a body, the SDK shows its own title **and** its own body for the outcome
  (`recommendedBody`, `requiredBody`, `blockedBody`, in en, de, ro and ru), so the screen always says
  why. A message with a title and no body shows no body.
- A `recommended` prompt with an image uses the SDK's own dialog, not a system alert (a system
  alert cannot show one).
- The image is not part of the prompt key (§6.1): changing only the image does not prompt again.

### 6.1 Prompt identity and dismissals

An update decision other than `none` has a **prompt key**, checked by `conformance/prompt.json`:

```
content = format + "\n"                                  // format "plain" when absent
          + for each locale of message, sorted by code (plain byte order):
              locale + US + (title ?? "") + US + (body ?? "") + US + (action ?? "") + RS
          (US = U+001F, RS = U+001E; no message → nothing after the newline)
key     = outcome + ":" + (ruleId ?? "") + ":" + (target ?? "") + ":" + hex8(fnv1a32(content))
                                                           // hex8: 8 lowercase hex digits
```

- **One prompt per key.** An app shows a one-time prompt (alert, sheet) once per key. A fresher
  manifest with new text for the same target gives a new key and may prompt again; the same text
  never does.
- **Dismissals are per key.** "Later" on a `recommended` prompt stores its key. A `recommended`
  decision whose key is stored is dismissed (not shown). SDKs keep the **20** most recent keys, so
  dismissing one update never brings back another. `required` and `block` ignore dismissals.
- **Freshest text first.** On launch the cached manifest is evaluated at once, so `required` and
  `block` show immediately. Anything else is shown only after this launch's config load finished
  (fresh, not modified, failed or timed out), so a prompt never shows text a fresher manifest is
  about to replace.
- **The store's answer first.** With a store source installed, `required` and `recommended` wait
  for its first answer of this launch (an answer, a failure or a timeout), so a prompt never shows
  and then vanishes as `store_not_ready`. `block` never waits.

## 7. Notices

`notices` in manifest order whose `when` matches and whose id is not in the dismissed set; rollout
bucket keyed by notice id. Fields: `id`, `when?`, `style` (`banner` | `sheet`, default `banner`),
`dismissible` (default `true`), `url?`, `text` (localized).

## 8. Review moments

`review.moment(id)` shows the store's review prompt only when all hold, in this order (the first
failing check is the reason):

| Reason | Check |
|---|---|
| `disabled` | `review` absent or `review.enabled === false` |
| `unknown_moment` | no moment with that id |
| `condition` | the moment's `when` does not match |
| `min_sessions` | `sessions < minSessions` (default 0) |
| `min_days` | days since first seen `< minDaysSinceInstall` (default 0) |
| `once_per_version` | already prompted on this version (`oncePerVersion` default `true`) |
| `cooldown` | last prompt less than `cooldownDays` ago (default 120) |
| `yearly_cap` | `maxPerYear` (default 3) prompts in the last 365 days |
| `ok` | show it |

Never ask the user a question before the prompt (Google Play policy) — moments are chosen by what
the user **did**, never by what they said they feel.

## 9. Feedback config

`feedback.enabled` (default `true`) and `feedback.when` (optional condition) decide whether the
feedback entry points show. `triggers` (below; legacy `shake` and `onError`, default `false`),
`screenshot` (default `true`), `email` (`optional` | `required` | `hidden`, default `optional`),
`kinds` (default `["bug","idea","question","praise"]`), `maxLength` (default 4000).

### 9.1 Feedback prompts

A **prompt** is a moment to offer the feedback form: its `trigger` (`shake`, `error` or
`screenshot`), its `action` (`ask` or `form`), the time it was raised, the trigger's `kind` (when
set), its `screenshotMode` and, for `attach`, the `screenshot` captured when it fired; for errors
an `errorName`, an `eventId` (the error tracker's) and a `source`. There is at most one; the SDK
exposes it as observable state. For `ask` the app shows its own question ("Something went wrong.
Tell us what happened?") and opens the form on yes; for `form` it opens the form straight away.
Checked by `conformance/feedback-prompt.json`.

**Triggers.** `feedback.triggers` maps each trigger to
`{ action?, screenshot?, kind?, userCanDisable? }`, resolved per trigger (checked by
`conformance/feedback.json`):

- `action`: `ask` (default for a listed trigger), `form` or `off`. A trigger that is not listed, or
  whose `action` is unknown, follows its legacy boolean: `shake: true` is `{ "action": "ask" }` for
  `shake`, `onError: true` the same for `error`; `screenshot` has no boolean and is `off`. The
  resolved config keeps `shake` and `onError` as "that trigger's action is not `off`".
- `screenshot`: `attach` (capture the screen when the trigger fires, before anything covers it, and
  pre-attach it), `offer` (default: the form offers a screenshot as before) or `off`. Unknown values
  read as `offer`; `feedback.screenshot: false` makes every trigger `off`.
- `kind`: the kind the form starts on; unknown kinds are dropped.
- `userCanDisable` (default `false`): the user may switch this trigger off on their device.

**The user's switch.** `setTriggerEnabled(trigger, on)` keeps the user's choice in the SDK's
storage (key `feedback.triggersOff`, the list of triggers switched off). It applies only to a
trigger with `userCanDisable`; the manifest's `off` always wins over the user's `on`. A trigger
**fires** when feedback is enabled, its action is not `off`, and the user has not switched it off.
`switches` lists, in the order `shake`, `error`, `screenshot`, `{ trigger, on }` for every trigger
whose action is not `off` and that has `userCanDisable`, while feedback is enabled: what a form
shows as "Shake to report a problem".

- **Shake**: while the app watches the prompt and the shake trigger fires, a shake raises a `shake`
  prompt. The motion sensor stays off otherwise.
- **Screenshot**: the same for a system screenshot (iOS `userDidTakeScreenshotNotification`,
  Android 14+ `Activity.ScreenCaptureCallback`). Where the platform cannot tell, it never fires.
- **Error**: `reportError(error, eventId?, source?)` raises an `error` prompt only when the client
  has started, the error trigger fires, no error prompt was raised within the cooldown (default 5
  minutes), and the current prompt, if any, is older than the cooldown (a fresh shake prompt the
  user may be answering stays). It returns whether it raised one.
- **Screenshots stay on the device until Send.** A pre-attached screenshot is only offered: the
  form shows it with a way to remove it, and it is sent only when it is in the draft the user sends.
- **Privacy**: the error's message and stack are never kept. `errorName` is kept only when it looks
  like an identifier (`^[A-Za-z_$][\w$.]{0,63}$`), `eventId` and `source` only when they look like
  tokens (`^[\w.:-]{1,64}$`); anything else is dropped, never truncated.
- **Context**: a report built while a prompt is up gets `trigger`, `error.name`, `error.source` and
  `sentry.event` (each when set) in its context, after plugin context and before the app's own; the
  prompt's event id wins over a plugin's last event id. The preview shows them.
- **Clearing**: `dismissPrompt()` forgets the prompt; a report accepted for sending clears it; a
  refused draft keeps it.

## 10. Localized text

`{ "<locale>": { "title"?, "body"?, "action"? } }`. Pick: exact locale (`de-AT`), then its language
(`de`), then `en`, then the first entry.

`title` and `action` are one line of plain text. How `body` reads is set by `format` next to the
text (on a platform entry, a rule or a notice):

- `plain` (default): show `body` as it is. A native alert will do.
- `markdown`: `body` is Markdown limited to paragraphs, line breaks, **bold**, *italic*,
  `[links](https://…)` and `-` / `1.` lists (no headings, images, code or HTML), read as in §10.1. The app renders it
  in its own dialog. An app that cannot render it shows it as it is, so it must still read fine as
  plain text: keep markup light.

Any other `format` value reads as `plain`. The update decision carries the `format` of the message
it picked: a rule's own message uses the rule's `format`; a rule without a message falls back to
the platform's message and the platform's `format`. Replies in a report thread (§11) follow the
`markdown` rule.

### 10.1 Reading `markdown`

Every SDK reads formatted text with the same small rules, checked by
`conformance/markdown.json`, so a message looks the same in every app:

- **Blocks.** Blank lines split blocks. A line starting with `-`, `*` or `+` and a space is a
  bullet item; `1.` or `1)` and a space is a numbered item (the first number is the list's start).
  Consecutive items form one list; a blank line between items keeps the list; switching between
  bullets and numbers starts a new list. An indented line after an item continues that item. Any
  other line belongs to a paragraph.
- **Line breaks.** Inside a block, every newline is a line break (trailing spaces are dropped).
- **Inline.** `**bold**` / `__bold__`, `*italic*` / `_italic_`, `***both***`. A delimiter opens only
  before a non-space and closes only after one; `_` inside a word (`snake_case`) is text. An
  unclosed delimiter is text.
- **Links.** `[label](address)` and `<address>`. Only `https:`, `http:` and `mailto:` addresses
  become links; for any other address only the label is kept. The address may contain balanced
  parentheses.
- **Escapes.** A backslash before ASCII punctuation (`\*`) gives the character itself.
- **Everything else** (headings, code, HTML, images) stays as text.

The result is a list of paragraphs, bullet lists and numbered lists whose text runs are plain,
bold, italic or links. SDKs that ship UI (`IautiPlatformUI` on Apple platforms, `com.iautilabs.platform:ui` on Android)
render it with native text views.

## 11. Report (what a feedback sink receives)

```jsonc
{
  "id": "6f1c…",                  // random, also the idempotency key
  "kind": "bug",
  "message": "The export button does nothing",
  "email": null,
  "context": { "screen": "export", "sentry.event": "a1b2…" },   // shown to the user first
  "attachments": [{ "filename": "screen.jpg", "contentType": "image/jpeg",
                    "data": "<base64>" | null, "url": "https://…" | null, "bytes": 182344 }],
  "app": { "id": "suitcase", "platform": "ios", "version": "0.2.0", "build": 41,
           "osVersion": "26.1", "locale": "de-AT", "installSource": "testflight" },
  "update": { "ruleId": "nudge-half", "outcome": "recommended", "manifestVersion": 7 },
  "createdAt": "2026-12-22T10:00:00Z"
}
```

Everything in a report is shown to the user before sending. Sinks must treat `id` as an
idempotency key: the offline queue may deliver the same report twice.

## 12. Check-in (what a presence sink receives)

An install tells the server what it runs, so the dashboard can count installs per version and
outcome. Every SDK builds the same JSON (`spec/conformance/presence.json`):

```jsonc
{
  "installId": "7f0c…",           // random, made on first launch; not an advertising or device id
  "app": { "id": "suitcase", "platform": "ios", "version": "1.2.0", "build": 41,
           "osVersion": "26.1", "locale": "de-AT", "region": "AT", "installSource": "testflight" },
  "sessions": 12,
  "firstSeenAt": "2026-11-01T08:00:00Z",
  "update": { "outcome": "recommended", "ruleId": "nudge-half", "target": "1.3.0" },  // without a manifest: left out
  "identity": { "userId": "u_42", "traits": { "plan": "pro" },
                "pushToken": "…", "pushTokenType": "apns" },                         // only after identify
  "at": "2026-12-22T10:00:00Z"
}
```

Unknown fields are left out, never sent as `null`. `update` is the final decision the app acts
on (after the store version lookup).

When to send: on start, on refresh (app foreground), when the final update decision changes,
and forced after `identify` and `resetIdentity`. A check-in is skipped when the last one sent
had the same key and is younger than the interval (default 12 h). The key is `app`, `update`
and `identity` with object keys sorted; sessions and timestamps are not part of it. A failed
check-in is not queued: the next start or refresh sends a fresh one.

`identity.pushTokenType` is optional: `apns` (a hex APNs device token), `fcm` (a Firebase Cloud
Messaging registration token) or `expo` (an `ExponentPushToken[…]`). Send it when the app knows
which service issued the token; the server infers it otherwise (§13.1). `pushToken` and
`pushTokenType` replace the stored values when given, like `userId`; a new `pushToken` without a
type clears the stored type, so a type never outlives the token it described.

## 13. Update reminders (push)

The server can remind outdated installs to update, by push, from a token the app sent with
`identify` (§12). Only update reminders go out this way (App Store Review Guideline 4.5.4: push is
not for marketing): the audience is always outdated installs and the payload always says
`type: "update"`. Checked by `conformance/push.json`.

### 13.1 Token type

```
type = identity.pushTokenType, when it is apns | fcm | expo
     else token starts with "ExponentPushToken["           → expo
     else platform = ios and token is 64 hex characters     → apns
     else platform = android                                → fcm
     else unknown (the install is never sent a push)
```

### 13.2 Audience

One platform at a time, and an install must match all of these:

- it has a push token of a known type and was seen in the last **90 days**;
- its version is not in the platform's `exempt` list;
- it is outdated: its last update outcome is one the sender picked (`recommended`, `required`), or
  its version is below a version the sender picked, which may not be above the platform's
  `latest` (or `minimum` when there is no `latest`);
- it was not sent a reminder in the last **7 days** (one reminder per install per week, kept by
  the server in a ledger, whoever sends it).

The dashboard shows the count before anything is sent.

### 13.3 Message and payload

Title and body per locale, defaulting to the platform's update `message` (§1). An install gets the
text picked for its locale by §10's rule; `markdown` bodies are sent as plain text. Every push
carries the same data, next to whatever the delivery service adds:

```jsonc
{ "iauti": { "type": "update", "target": "1.3.0", "storeUrl": "https://apps.apple.com/app/id6836793095" } }
```

`target` is the install's update target (or the platform's `latest`), `storeUrl` the platform's.
Either may be missing. Where a service only carries string values (FCM `data`), `iauti` is the
same object as a JSON string.

### 13.4 Reading it in the app

SDKs read a notification's payload with one function (`updateFromNotification`,
`UpdateNotification.parse`):

- look for `iauti` at the top of the payload, then under `data`;
- a string is parsed as JSON; anything that is not an object, or whose `type` is not `update`, is
  not an update reminder (`null`);
- `storeUrl` is kept only for `https:`, `itms-apps:` and `market:` addresses; `target` only when it
  is a string.

On a tap, an app opens `storeUrl` (or its own store page when there is none).
