---
'@iauti/platform': patch
'@iauti/platform-react-native': patch
'@iauti/platform-cloud': patch
'@iauti/platform-supabase': patch
'@iauti/platform-sentry': patch
---

Plugin contract shapes are built with named factories: `AttachmentFactory` (with `base64Bytes`), `SinkResultFactory`, `IdeaFactory` and `CapturedErrorFactory` in `@iauti/platform`, and `ReportUploadFactory` in `@iauti/platform-cloud`. The React Native, cloud, Supabase and Sentry plugins use them. No behaviour change.
