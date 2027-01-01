---
"@iauti/platform": minor
"@iauti/platform-react-native": minor
---

Update screens can show an image and always say why. Set `image` (an https URL) on a platform or a rule in the manifest and the update prompt shows it above the title; `<UpdatePrompt image={…} />` sets the app's own default. With no title and no body in the manifest, the prompt now shows the SDK's title and a short explanation (`recommendedBody`, `requiredBody`, `blockedBody` in en, de, ro and ru). Same behaviour in the Swift and Android SDKs.
