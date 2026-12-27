---
'@iauti/platform': patch
---

`review()` no longer makes `start()` fail when no review presenter is installed (no `expo-store-review`, or a host without store reviews): `moment()` answers `unavailable`, as documented.
