import { readFileSync } from 'node:fs';
import { createTranslator } from 'next-intl';
import { renderToString as render } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../messages/en';
import de from '../messages/de';
import sdk from '../../../sdks/js-core/package.json';
import { SdkSnippets } from '../src/components/sdk-snippets';
import { withIntl } from './support/intl';
import { HERO_SNIPPETS } from '../src/lib/landing';
import { DEFAULT_API_HOST, initialSdk, SDK_VERSION, setupSnippets } from '../src/lib/snippets';

const renderToString = (node: React.ReactNode) => render(node).replaceAll('<!-- -->', '');
const key = 'ipk_' + 'c'.repeat(36);
const setup = setupSnippets({ slug: 'my-app', publicKey: key, apiHost: DEFAULT_API_HOST });

describe('SDK versions in the install lines', () => {
  it('come from the @iauti/platform package, not from the source', () => {
    expect(SDK_VERSION).toBe(sdk.version);
    const [, swift, kotlin] = setup;
    expect(swift!.install).toContain(`from: "${sdk.version}"`);
    for (const a of ['core', 'cloud', 'android', 'ui']) expect(kotlin!.install).toContain(`com.iautilabs.platform:${a}:${sdk.version}`);
    const src = readFileSync(new URL('../src/lib/snippets.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/from: \\?"\d+\.\d+\.\d+/);
    expect(src).not.toMatch(/com\.iautilabs\.platform:[a-z]+:\d/);
  });
});

describe('setup snippets', () => {
  it('Kotlin imports every class it uses', () => {
    const kotlin = setup[2]!.code;
    for (const name of ['IautiPlatform', 'AndroidPlatform', 'SharedPreferencesStorage', 'PlatformCloud', 'ProcessLifecycleOwner', 'DefaultLifecycleObserver', 'LifecycleOwner', 'lifecycleScope', 'launch', 'Application']) {
      expect(kotlin).toMatch(new RegExp(`^import [\\w.]+\\.${name}$`, 'm'));
    }
  });

  it('the first tab follows the platforms the app ships on', () => {
    expect(initialSdk(['ios'])).toBe('swift');
    expect(initialSdk(['android', 'android'])).toBe('kotlin');
    expect(initialSdk(['ios', 'android'])).toBe('react-native');
    expect(initialSdk([])).toBe('react-native');
  });
});

describe('landing hero snippets', () => {
  it('one per SDK, in the same order as the dashboard', () => {
    expect(HERO_SNIPPETS.map((s) => s.id)).toEqual(setup.map((s) => s.id));
    expect(HERO_SNIPPETS.map((s) => s.label)).toEqual(setup.map((s) => s.label));
  });

  // The hero is shorter, but each call it shows is one the copy-paste snippet makes too.
  const calls: Record<string, string[]> = {
    'react-native': ["createPlatform({ app: '", '.use(reactNativePlatform())', ".use(platformCloud({ key: '", '.use(storeReview())', 'updates()', 'notices()', 'feedback()', 'review()', 'await ops.start()'],
    swift: ['IautiPlatform(app: "', '.use(PlatformCloud(key: "', '.use(ITunesLookup(', '.platformUpdatePrompt(ops)', '.task { await ops.start() }', 'import IautiPlatformCloud', 'import IautiPlatformUI', '@main'],
    kotlin: ['.builder(app = "', 'info = AndroidPlatform.info(this))', '.use(storage)', '.use(PlatformCloud(key = "', 'storage = storage))', '.build()', 'platform.start()', 'SharedPreferencesStorage(this)'],
  };
  it.each(HERO_SNIPPETS.map((s) => [s.id, s.code] as const))('%s matches the setup snippet', (id, code) => {
    const full = setup.find((s) => s.id === id)!.code;
    for (const c of calls[id]!) {
      expect(code).toContain(c);
      expect(full).toContain(c);
    }
  });

  it('renders as tabs with a label per SDK in every language', () => {
    for (const messages of [en, de]) {
      const t = createTranslator({ locale: 'en', messages, namespace: 'Landing.hero' });
      const html = renderToString(
        <SdkSnippets variant="hero" tabsLabel={t('sdkTabs')} snippets={HERO_SNIPPETS.map((s) => ({ ...s, codeLabel: t('snippetLabel', { sdk: s.label }) }))} />,
      );
      expect(html).toContain(`aria-label="${t('sdkTabs')}"`);
      expect(html.match(/role="tab"/g)).toHaveLength(3);
      expect(html).toMatch(/id="[^"]*-tab-react-native" aria-selected="true"/);
      for (const s of HERO_SNIPPETS) expect(html).toContain(`aria-label="${t('snippetLabel', { sdk: s.label })}"`);
      expect(html).toMatch(/id="[^"]*-panel-swift"[^>]*hidden/);
      // The hero shows code only: no install line, no copy buttons.
      expect(html).not.toContain('Copy');
    }
  });
});

describe('setup tabs', () => {
  it('show install and code with copy buttons, opening the chosen SDK', () => {
    const html = renderToString(withIntl(<SdkSnippets snippets={setup} initial="kotlin" />));
    expect(html).toMatch(/id="[^"]*-tab-kotlin" aria-selected="true"/);
    expect(html).toMatch(/id="[^"]*-panel-react-native"[^>]*hidden/);
    expect(html.match(/Copy snippet/g)).toHaveLength(3);
    expect(html).toContain('npm install @iauti/platform');
    expect(html).toContain('PlatformCloud(key = &quot;' + key);
  });

  it('label install and copy in German', () => {
    const html = renderToString(withIntl(<SdkSnippets snippets={setup} />, 'de'));
    expect(html.match(/Code kopieren/g)).toHaveLength(3);
    expect(html).toContain('>Installieren<');
    expect(html).not.toContain('Copy');
  });
});
