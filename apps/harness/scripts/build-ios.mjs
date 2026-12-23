#!/usr/bin/env node
// Release simulator build of the harness, JS bundled in: prebuild (CNG) → xcodebuild → build/PlatformHarness.app.
// Everything Xcode writes (DerivedData) stays under build/, so `--clean` can give the disk back.
//
//   pnpm --filter @iauti/platform-harness build:ios            # build
//   pnpm --filter @iauti/platform-harness build:ios --clean    # delete ios/, build/DerivedData, Pods (keeps the .app)
//   pnpm --filter @iauti/platform-harness build:ios --clean-all  # also the .app
//   pnpm --filter @iauti/platform-harness build:ios --device     # signed iPhone build → build/PlatformHarness-device.app
//     (APPLE_TEAM_ID, default 8VM589TX92; Xcode signs automatically and registers the phone)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(root, 'build');
const derived = join(build, 'DerivedData');
const args = new Set(process.argv.slice(2));
const device = args.has('--device');
const app = join(build, device ? 'PlatformHarness-device.app' : 'PlatformHarness.app');
const run = (cmd, argv, opts = {}) => execFileSync(cmd, argv, { cwd: root, stdio: 'inherit', ...opts });
const freeGb = () => {
  const s = statfsSync(root);
  return (s.bavail * s.bsize) / 1e9;
};

if (args.has('--clean') || args.has('--clean-all')) {
  for (const p of [derived, join(root, 'ios')]) rmSync(p, { recursive: true, force: true });
  if (args.has('--clean-all')) rmSync(build, { recursive: true, force: true });
  console.log(`[harness] cleaned; ${freeGb().toFixed(1)} GB free`);
  process.exit(0);
}

// Pods take ~1.4 GB (prebuilt React Native core), the Release DerivedData under 1 GB.
const MIN_GB = Number(process.env.HARNESS_MIN_FREE_GB ?? 2);
const needGb = MIN_GB + (existsSync(join(root, 'ios', 'Pods')) ? 1 : 2.5);
if (freeGb() < needGb) {
  console.error(`[harness] only ${freeGb().toFixed(1)} GB free; this build needs about ${needGb.toFixed(1)} GB.`);
  process.exit(2);
}

if (!args.has('--no-prebuild')) run('npx', ['expo', 'prebuild', '--platform', 'ios', '--clean', '--no-install'], { env: { ...process.env, CI: '1' } });
if (!existsSync(join(root, 'ios', 'Pods'))) {
  run('pod', ['install'], { cwd: join(root, 'ios'), env: { ...process.env, LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' } });
  // Only the Release core is used here: drop the debug tarballs (~250 MB).
  for (const dir of ['ReactNativeCore-artifacts', 'ReactNativeDependencies-artifacts', 'hermes-engine-artifacts'])
    for (const f of existsSync(join(root, 'ios', 'Pods', dir)) ? readdirSync(join(root, 'ios', 'Pods', dir)) : [])
      if (f.includes('-debug')) rmSync(join(root, 'ios', 'Pods', dir, f), { force: true });
}

// Watch the disk while Xcode runs: stop before it fills.
const watch = setInterval(() => {
  if (freeGb() < MIN_GB) {
    console.error(`[harness] free space below ${MIN_GB} GB: stopping the build.`);
    process.kill(process.pid, 'SIGTERM');
  }
}, 5000);
try {
  const target = device
    ? ['-sdk', 'iphoneos', '-destination', 'generic/platform=iOS', '-allowProvisioningUpdates',
       `DEVELOPMENT_TEAM=${process.env.APPLE_TEAM_ID ?? '8VM589TX92'}`, 'CODE_SIGN_STYLE=Automatic']
    : ['-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator', 'CODE_SIGNING_ALLOWED=NO'];
  run('xcodebuild', [
    '-workspace', 'ios/PlatformHarness.xcworkspace',
    '-scheme', 'PlatformHarness',
    '-configuration', 'Release',
    ...target,
    '-derivedDataPath', derived,
    'ARCHS=arm64',
    'ONLY_ACTIVE_ARCH=YES',
    'COMPILER_INDEX_STORE_ENABLE=NO',
    'DEBUG_INFORMATION_FORMAT=dwarf',
    'build',
  ]);
} finally {
  clearInterval(watch);
}
rmSync(app, { recursive: true, force: true });
cpSync(join(derived, 'Build', 'Products', device ? 'Release-iphoneos' : 'Release-iphonesimulator', 'PlatformHarness.app'), app, { recursive: true });
console.log(`[harness] ${app} (${freeGb().toFixed(1)} GB free)`);
