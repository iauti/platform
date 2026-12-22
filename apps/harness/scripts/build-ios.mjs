#!/usr/bin/env node
// Release simulator build of the harness, JS bundled in: prebuild (CNG) → xcodebuild → build/PlatformHarness.app.
// Everything Xcode writes (DerivedData) stays under build/, so `--clean` can give the disk back.
//
//   pnpm --filter @iauti/platform-harness build:ios            # build
//   pnpm --filter @iauti/platform-harness build:ios --clean    # delete ios/, build/DerivedData, Pods (keeps the .app)
//   pnpm --filter @iauti/platform-harness build:ios --clean-all  # also the .app
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, rmSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(root, 'build');
const derived = join(build, 'DerivedData');
const app = join(build, 'PlatformHarness.app');
const args = new Set(process.argv.slice(2));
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

const MIN_GB = Number(process.env.HARNESS_MIN_FREE_GB ?? 2);
if (freeGb() < MIN_GB + 1.5) {
  console.error(`[harness] only ${freeGb().toFixed(1)} GB free; a build needs about 1.5 GB more than the ${MIN_GB} GB floor.`);
  process.exit(2);
}

if (!args.has('--no-prebuild')) run('npx', ['expo', 'prebuild', '--platform', 'ios', '--clean', '--no-install'], { env: { ...process.env, CI: '1' } });
if (!existsSync(join(root, 'ios', 'Pods'))) run('pod', ['install'], { cwd: join(root, 'ios'), env: { ...process.env, RCT_USE_PREBUILT_RNCORE: '1', RCT_USE_RN_DEP: '1' } });

// Watch the disk while Xcode runs: stop before it fills.
const watch = setInterval(() => {
  if (freeGb() < MIN_GB) {
    console.error(`[harness] free space below ${MIN_GB} GB: stopping the build.`);
    process.kill(process.pid, 'SIGTERM');
  }
}, 5000);
try {
  run('xcodebuild', [
    '-workspace', 'ios/PlatformHarness.xcworkspace',
    '-scheme', 'PlatformHarness',
    '-configuration', 'Release',
    '-sdk', 'iphonesimulator',
    '-destination', 'generic/platform=iOS Simulator',
    '-derivedDataPath', derived,
    'ARCHS=arm64',
    'ONLY_ACTIVE_ARCH=YES',
    'CODE_SIGNING_ALLOWED=NO',
    'COMPILER_INDEX_STORE_ENABLE=NO',
    'DEBUG_INFORMATION_FORMAT=dwarf',
    'build',
  ]);
} finally {
  clearInterval(watch);
}
rmSync(app, { recursive: true, force: true });
cpSync(join(derived, 'Build', 'Products', 'Release-iphonesimulator', 'PlatformHarness.app'), app, { recursive: true });
console.log(`[harness] ${app} (${freeGb().toFixed(1)} GB free)`);
