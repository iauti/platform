---
'@iauti/platform': patch
---

The update, review and start engines build their results with named factories instead of inline literals: `UpdateResultFactory`, `ReviewDecisionFactory`, `ReviewMomentResultFactory`, `ReviewPromptRecordFactory`, `StartResultFactory`, `SessionRecordFactory` and `EvalContextFactory`, exported along with the shapes they build (`ReviewDecision`, `ReviewMomentResult`, `ReviewMomentReason`, `ReviewPromptRecord`, `SessionRecord`). No behaviour change.
