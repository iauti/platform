#!/usr/bin/env node
// Runs `e2e run` against production with the keys the suite needs, read from the environment or,
// on a Mac, from the login keychain. The values go only into the child process environment: this
// script never prints them, and e2e.config.ts registers them as secrets so reports redact them.
//
//   pnpm --filter @iauti/platform-e2e test:e2e [e2e run flags…]
//
// Defaults: headless, `--reporter list,junit,markdown`. Pass any other `e2e run` flags after it.
//
//   pnpm --filter @iauti/platform-e2e test:mobile [e2e run flags…]   # the harness app on an iOS simulator
//   pnpm --filter @iauti/platform-e2e test:mobile-live [e2e run flags…]   # its Live screen against the cloud
//
// `--mobile` runs mobile.config.ts: offline, so no Supabase or Stripe key is needed; agent steps
// use the same model selection.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const liveRun = process.argv.includes('--mobile-live');
const mobileRun = process.argv.includes('--mobile') || liveRun;
/** The offline mobile suite needs no service key; the live one makes its project with it. */
const needsService = !mobileRun || liveRun;

/** env name → keychain service (account = env name). */
const KEYS = {
  SUPABASE_SERVICE_ROLE_KEY: 'iauti-platform-service-role',
  STRIPE_SECRET_KEY: 'iauti-platform-stripe-test',
  AI_GATEWAY_API_KEY: 'iauti-platform-ai-gateway',
};

const env = { ...process.env, E2E_TELEMETRY_DISABLED: process.env.E2E_TELEMETRY_DISABLED ?? '1' };
const found = [];
for (const [name, service] of Object.entries(KEYS)) {
  // The mobile suite is offline: it needs no service keys, only (maybe) a model.
  if (!needsService && name !== 'AI_GATEWAY_API_KEY') continue;
  if (liveRun && name === 'STRIPE_SECRET_KEY') continue;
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
// Agent steps: the Codex CLI login on this machine (ChatGPT subscription), else AI Gateway.
// E2E_AGENT=codex|gateway|none forces one. The Codex tokens are handed over read-only through
// E2E_OAUTH_CREDENTIALS, so e2e never refreshes (and so never rotates) the Codex CLI's login.
function codexCredentials() {
  const file = join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'auth.json');
  if (!existsSync(file)) return { reason: 'no ~/.codex/auth.json (run `codex login`)' };
  try {
    const t = JSON.parse(readFileSync(file, 'utf8')).tokens ?? {};
    const claims = JSON.parse(Buffer.from(String(t.access_token).split('.')[1], 'base64url').toString());
    const expires = claims.exp * 1000;
    if (expires - Date.now() < 10 * 60_000) return { reason: 'the Codex login has expired: run `codex` once to refresh it' };
    return { json: JSON.stringify({ openai: { access: t.access_token, refresh: t.refresh_token, expires, accountId: t.account_id } }) };
  } catch {
    return { reason: '~/.codex/auth.json is not a ChatGPT login' };
  }
}
const wanted = env.E2E_AGENT ?? 'auto';
let agent = 'none';
let agentNote = '';
if (wanted === 'codex' || wanted === 'auto') {
  const codex = codexCredentials();
  if (codex.json) {
    env.E2E_OAUTH_CREDENTIALS = codex.json;
    agent = 'codex';
  } else agentNote = codex.reason;
}
if (agent === 'none' && (wanted === 'gateway' || wanted === 'auto') && env.AI_GATEWAY_API_KEY) agent = 'gateway';
if (wanted === 'codex' && agent !== 'codex') {
  console.error(`[e2e] E2E_AGENT=codex but ${agentNote}.`);
  process.exit(2);
}
env.E2E_AGENT_SOURCE = agent;
found.push(`agent=${agent}${agent === 'none' && agentNote ? ` (${agentNote})` : ''}`);
console.log(`[e2e] ${found.join(' · ')}`);
if (needsService && !env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[e2e] SUPABASE_SERVICE_ROLE_KEY is required (keychain service iauti-platform-service-role).');
  process.exit(2);
}

const args = process.argv.slice(2).filter((a) => a !== '--mobile' && a !== '--mobile-live');
if (mobileRun && !args.includes('--config')) args.unshift('--config', liveRun ? 'mobile-live.config.ts' : 'mobile.config.ts');
const hasReporter = args.some((a) => a === '--reporter' || a.startsWith('--reporter='));
const run = ['run', ...(hasReporter ? [] : ['--reporter', 'list,junit,markdown']), ...args];
const bin = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'e2e.cmd' : 'e2e');
const child = spawn(bin, run, { cwd: root, env, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
