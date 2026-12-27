---
'@iauti/platform-react-native': patch
---

Apps bundle again with 0.3.x: `PlatformErrorBoundary` used a `declare` class field, which the React Native / Expo Babel preset rejects, so Metro failed on `src/react.tsx`. A test now compiles every source file with `babel-preset-expo`.
