#!/usr/bin/env node
// Release APK of the harness, JS bundled in: prebuild (CNG) → gradle assembleRelease → build/PlatformHarness.apk.
// arm64 only (phones and Apple-silicon emulators); the Expo template signs release with the debug key.
//
//   pnpm --filter @iauti/platform-harness build:android          # build
//   pnpm --filter @iauti/platform-harness build:android --clean  # delete android/ (keeps the .apk)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, statfsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(root, 'build');
const apk = join(build, 'PlatformHarness.apk');
const args = new Set(process.argv.slice(2));
const run = (cmd, argv, opts = {}) => execFileSync(cmd, argv, { cwd: root, stdio: 'inherit', ...opts });
const freeGb = () => {
  const s = statfsSync(root);
  return (s.bavail * s.bsize) / 1e9;
};

if (args.has('--clean')) {
  rmSync(join(root, 'android'), { recursive: true, force: true });
  console.log(`[harness] cleaned; ${freeGb().toFixed(1)} GB free`);
  process.exit(0);
}
if (freeGb() < 5) {
  console.error(`[harness] only ${freeGb().toFixed(1)} GB free; the Android build needs about 5 GB.`);
  process.exit(2);
}

if (!args.has('--no-prebuild')) run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install'], { env: { ...process.env, CI: '1' } });
// Gradle needs the SDK: ANDROID_HOME, else Android Studio's default location.
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(homedir(), 'Library', 'Android', 'sdk');
if (!existsSync(sdk)) {
  console.error(`[harness] no Android SDK at ${sdk}; set ANDROID_HOME.`);
  process.exit(2);
}
run('./gradlew', ['assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', '-q'], { cwd: join(root, 'android'), env: { ...process.env, ANDROID_HOME: sdk } });
mkdirSync(build, { recursive: true });
cpSync(join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), apk);
console.log(`[harness] ${apk} (${freeGb().toFixed(1)} GB free)`);
