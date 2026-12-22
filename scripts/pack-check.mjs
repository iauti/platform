import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Packs every public package as npm would publish it (`pnpm pack`, the same step `changeset
 * publish` runs), installs the tarballs into a fresh npm project and proves the result works:
 * manifest fields set, no workspace or catalog specifiers left, only the intended files, every
 * export target present, and the pure packages import in Node as ESM and CommonJS.
 *
 * Run after `pnpm build`. Deletes everything it creates.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_PACKAGES = [
  'sdks/js-core',
  'sdks/react-native',
  'plugins/cloud',
  'plugins/sentry',
  'plugins/firebase',
  'plugins/supabase',
];
// Imports react / react-native at load time: checked for files and types only.
const NOT_NODE_LOADABLE = new Set(['@iauti/platform-react-native']);

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${command} ${args.join(' ')} failed in ${cwd}`);
  return result.stdout;
}

const temporary = mkdtempSync(join(tmpdir(), 'iauti-platform-pack-'));
try {
  const tarballs = [];
  const sources = new Map();
  for (const dir of PUBLIC_PACKAGES) {
    const source = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'));
    sources.set(source.name, { dir, source });
    const before = new Set(readdirSync(temporary));
    run('pnpm', ['pack', '--pack-destination', temporary], join(root, dir));
    const created = readdirSync(temporary).filter((file) => !before.has(file) && file.endsWith('.tgz'));
    assert.equal(created.length, 1, `pnpm pack in ${dir} made ${created.length} tarballs`);
    tarballs.push(join(temporary, created[0]));
  }

  const consumer = join(temporary, 'consumer');
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({ name: 'packed-consumer', private: true, version: '1.0.0', type: 'module' }),
  );
  // Peers (react, react-native, expo-*) are the app's: not installed here.
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--legacy-peer-deps', '--offline', ...tarballs], consumer);

  for (const [name, { dir, source }] of sources) {
    const installed = join(consumer, 'node_modules', name);
    const manifest = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'));
    assert.equal(manifest.name, name);
    assert.equal(manifest.version, source.version);
    assert.equal(manifest.private, undefined, `${name} is private`);
    assert.equal(manifest.license, 'MIT', `${name} license`);
    assert.ok(manifest.description, `${name} has no description`);
    assert.equal(manifest.repository?.url, 'git+https://github.com/iauti/platform.git', `${name} repository`);
    assert.equal(manifest.repository?.directory, dir, `${name} repository.directory`);
    assert.equal(manifest.publishConfig?.access, 'public', `${name} publishConfig.access`);
    for (const section of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [dependency, spec] of Object.entries(manifest[section] ?? {})) {
        assert.doesNotMatch(spec, /^(catalog|workspace|link|file):/, `${name} ${section}.${dependency}: ${spec}`);
      }
    }
    if (manifest.peerDependencies?.['@iauti/platform'] || manifest.dependencies?.['@iauti/platform']) {
      const core = sources.get('@iauti/platform').source.version;
      const range = manifest.peerDependencies?.['@iauti/platform'] ?? manifest.dependencies['@iauti/platform'];
      assert.equal(range, `^${core}`, `${name} should ask for @iauti/platform ^${core}, got ${range}`);
    }

    const top = readdirSync(installed);
    for (const file of ['package.json', 'README.md', 'LICENSE', 'dist', 'src']) {
      assert.ok(top.includes(file), `${name} is missing ${file}`);
    }
    for (const unwanted of ['test', 'tests', 'node_modules', 'tsconfig.json', 'tsdown.config.ts', 'vitest.config.ts']) {
      assert.ok(!top.includes(unwanted), `${name} publishes ${unwanted}`);
    }
    const readme = readFileSync(join(installed, 'README.md'), 'utf8');
    assert.match(readme, new RegExp(`npm install ${name.replace('/', '\\/')}`), `${name} README has no install line`);
    assert.doesNotMatch(readme, /\]\(\.\.?\//, `${name} README has a relative link, which breaks on npmjs.com`);

    const targets = [manifest.main, manifest.module, manifest.types, manifest['react-native']];
    const collect = (value) => {
      if (typeof value === 'string') targets.push(value);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    collect(manifest.exports);
    for (const target of targets.filter(Boolean)) {
      assert.ok(existsSync(join(installed, target)), `${name} points at ${target}, which is not in the tarball`);
    }

    if (!NOT_NODE_LOADABLE.has(name)) {
      const esm = await import(pathToFileURL(join(installed, manifest.exports['.'].import.default)).href);
      const cjs = createRequire(join(consumer, 'index.cjs'))(name);
      assert.ok(Object.keys(esm).length > 0, `${name} ESM entry exports nothing`);
      assert.deepEqual(Object.keys(cjs).sort(), Object.keys(esm).sort(), `${name} ESM and CJS exports differ`);
    }
    console.log(`  ${name}@${manifest.version} ok`);
  }

  const { createPlatform } = await import(pathToFileURL(join(consumer, 'node_modules/@iauti/platform/dist/index.mjs')).href);
  assert.equal(typeof createPlatform, 'function', '@iauti/platform has no createPlatform');
  console.log(`Packed npm consumer verified: ${sources.size} packages`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
