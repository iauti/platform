#!/usr/bin/env node
/**
 * Copies the server modules' source into the edge functions, where Deno can import it:
 *
 *   packages/billing/src        → server/supabase/functions/_shared/billing/
 *   packages/mail/src           → server/supabase/functions/_shared/mail/
 *   packages/notifications/src  → server/supabase/functions/_shared/notifications/
 *   packages/team/src           → server/supabase/functions/_shared/team/
 *
 * `supabase functions deploy` bundles only what sits under supabase/functions, and Deno wants
 * explicit `.ts` extensions, so the copy adds them to relative imports and turns the workspace
 * imports (`@iauti/platform-mail`) into relative ones. The packages stay the source of truth;
 * never edit the copies. Run after changing a package:
 *
 *   node scripts/vendor-server-modules.mjs          # write
 *   node scripts/vendor-server-modules.mjs --check  # exit 1 when a copy is stale (a test runs this)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'server/supabase/functions/_shared');
export const MODULES = [
  { name: 'billing', pkg: '@iauti/platform-billing' },
  { name: 'mail', pkg: '@iauti/platform-mail' },
  { name: 'notifications', pkg: '@iauti/platform-notifications' },
  { name: 'push', pkg: '@iauti/platform-push' },
  { name: 'team', pkg: '@iauti/platform-team' },
];

const header = (from) =>
  `// Generated from ${from} by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.\n`;

/** Relative specifiers get `.ts`; workspace packages become `../<name>/index.ts`. */
export function rewrite(source, files) {
  return source.replace(/(\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\2/g, (whole, lead, quote, spec) => {
    const mod = MODULES.find((m) => m.pkg === spec);
    if (mod) return `${lead}${quote}../${mod.name}/index.ts${quote}`;
    if (!spec.startsWith('.') || /\.ts$/.test(spec)) return whole;
    const bare = spec.replace(/^\.\//, '');
    const asFile = files.has(`${bare}.ts`) ? `${spec}.ts` : files.has(`${bare}/index.ts`) ? `${spec}/index.ts` : null;
    if (!asFile) throw new Error(`cannot resolve ${spec}`);
    return `${lead}${quote}${asFile}${quote}`;
  });
}

function listTs(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? listTs(p, base) : e.name.endsWith('.ts') ? [relative(base, p)] : [];
  });
}

/** The files the copy should hold: { path → contents }. */
export function expected() {
  const out = new Map();
  for (const m of MODULES) {
    const src = join(root, 'packages', m.name, 'src');
    const files = new Set(listTs(src));
    for (const f of files) {
      const from = `packages/${m.name}/src/${f}`;
      out.set(join(m.name, f), header(from) + rewrite(readFileSync(join(src, f), 'utf8'), files));
    }
  }
  return out;
}

export function stale() {
  const want = expected();
  const have = existsSync(target) ? new Set(MODULES.flatMap((m) => (existsSync(join(target, m.name)) ? listTs(join(target, m.name)).map((f) => join(m.name, f)) : []))) : new Set();
  const problems = [];
  for (const [path, contents] of want) {
    if (!have.has(path)) problems.push(`missing ${path}`);
    else if (readFileSync(join(target, path), 'utf8') !== contents) problems.push(`stale ${path}`);
  }
  for (const path of have) if (!want.has(path)) problems.push(`extra ${path}`);
  return problems;
}

export function write() {
  for (const m of MODULES) rmSync(join(target, m.name), { recursive: true, force: true });
  for (const [path, contents] of expected()) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), contents);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const problems = stale();
    if (problems.length) {
      console.error(`Edge function copies are out of date (run node scripts/vendor-server-modules.mjs):\n  ${problems.join('\n  ')}`);
      process.exit(1);
    }
    console.log('Edge function copies are current.');
  } else {
    write();
    console.log(`Vendored ${MODULES.map((m) => m.name).join(', ')} into ${relative(root, target)}`);
  }
}
