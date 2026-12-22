#!/usr/bin/env node
// Runs `e2e run` against production with the keys the suite needs, read from the environment or,
// on a Mac, from the login keychain. The values go only into the child process environment: this
// script never prints them, and e2e.config.ts registers them as secrets so reports redact them.
//
//   pnpm --filter @iauti/platform-e2e test:e2e [e2e run flags…]
//
// Defaults: headless, `--reporter list,junit,markdown`. Pass any other `e2e run` flags after it.
import { execFileSync, spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** env name → keychain service (account = env name). */
const KEYS = {
  SUPABASE_SERVICE_ROLE_KEY: 'iauti-platform-service-role',
  STRIPE_SECRET_KEY: 'iauti-platform-stripe-test',
  AI_GATEWAY_API_KEY: 'iauti-platform-ai-gateway',
};

const env = { ...process.env, E2E_TELEMETRY_DISABLED: process.env.E2E_TELEMETRY_DISABLED ?? '1' };
const found = [];
for (const [name, service] of Object.entries(KEYS)) {
  if (!env[name] && process.platform === 'darwin') {
    try {
      const value = execFileSync('security', ['find-generic-password', '-s', service, '-a', name, '-w'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (value) env[name] = value;
    } catch {
      // Not in the keychain: the suite says what it skips.
    }
  }
  found.push(`${name}=${env[name] ? 'set' : 'missing'}`);
}
console.log(`[e2e] ${found.join(' · ')}`);
if (!env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[e2e] SUPABASE_SERVICE_ROLE_KEY is required (keychain service iauti-platform-service-role).');
  process.exit(2);
}

const args = process.argv.slice(2);
const hasReporter = args.some((a) => a === '--reporter' || a.startsWith('--reporter='));
const run = ['run', ...(hasReporter ? [] : ['--reporter', 'list,junit,markdown']), ...args];
const bin = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'e2e.cmd' : 'e2e');
const child = spawn(bin, run, { cwd: root, env, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
