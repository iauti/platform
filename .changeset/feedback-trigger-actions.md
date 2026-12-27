---
'@iauti/platform': minor
'@iauti/platform-react-native': minor
---

Feedback triggers are configurable (spec §9.1): `feedback.triggers` sets for `shake`, `error` and the new `screenshot` (a system screenshot) whether the app asks first or opens the form straight away, whether the screen is attached when it fires (the user can remove it), the kind to start on, and whether users can switch the trigger off on their device. The old `shake` / `onError` booleans still mean "ask". New: `feedback.switches$`, `triggerEnabled`, `setTriggerEnabled`, `trigger()`, prompt `action` / `kind` / `screenshot` / `screenshotMode`, `useFeedbackSwitches`, and `expo-screen-capture` as an optional peer for the screenshot trigger. The Swift and Kotlin SDKs and their ready-made forms (thumbnail with remove, the user's switches) follow the same rules, and the dashboard edits each trigger.
