---
'@iauti/platform': patch
'@iauti/platform-react-native': patch
'@iauti/platform-cloud': patch
---

Feedback reports carry the install source in `app.installSource`. The Cloud plugin sends only the
attachments the API takes (up to 3 PNG/JPEG/WebP images of up to 5 MB), keeps a rate-limited
report (429) queued and drops one the API refuses as too large (413/415). Numbered list items in
`PlatformText` line up whatever the marker width.
