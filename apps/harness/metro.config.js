// Expo's default config finds the pnpm workspace root, watches it and resolves workspace
// packages (the SDK from source via its `react-native` export) and spec/conformance JSON.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
