import { describe, expect, it, vi } from 'vitest';
import { renderToString as render } from 'react-dom/server';
import { withIntl } from './support/intl';
import type { StoreApp } from '../src/lib/stores';

/** Server rendering separates adjacent text with <!-- -->; drop it so assertions read naturally. */
const renderToString = (node: React.ReactNode, locale: 'en' | 'de' = 'en') => render(withIntl(node, locale)).replaceAll('<!-- -->', '');

vi.mock('../src/app/[locale]/(app)/new/actions', () => ({ findApps: vi.fn(), findOnPlay: vi.fn(), checkSlug: vi.fn(), createApp: vi.fn() }));

const { AddAppWizard, inputFrom } = await import('../src/app/[locale]/(app)/new/wizard');
const { FindStep } = await import('../src/app/[locale]/(app)/new/find-step');
const { DefaultsStep } = await import('../src/app/[locale]/(app)/new/defaults-step');
const noop = () => {};

const iosApp: StoreApp = {
  platform: 'ios', name: 'Spotify: Music and Podcasts', developer: 'Spotify', bundleId: 'com.spotify.client', storeId: '324684580',
  storeUrl: 'https://apps.apple.com/app/id324684580', icon: 'https://is1-ssl.mzstatic.com/icon.jpg', version: '9.2.10', minimumOs: '16.1',
};
const playApp: StoreApp = { platform: 'android', name: 'Spotify: Music and Podcasts', developer: 'Spotify AB', bundleId: 'com.spotify.client', storeUrl: 'https://play.google.com/store/apps/details?id=com.spotify.client' };

describe('add-an-app wizard', () => {
  it('starts on Find with search, country and the by-hand way out', () => {
    const html = renderToString(<AddAppWizard apiHost="https://h" first />);
    expect(html).toContain('Add your first app');
    expect(html).toMatch(/aria-current="step"[^>]*>.*Find/);
    expect(html).toContain('Search stores');
    expect(html).toContain('Skip, enter by hand');
    expect(html).toContain('App Store country');
    // The field's name is its own, not "… Search stores" from the button inside the same label.
    expect(html).toMatch(/<input[^>]*aria-label="App name, store link or bundle id"/);
  });

  it('lists matches as buttons with icon, developer, platform and version', () => {
    const html = renderToString(
      <FindStep query="spotify" country="us" result={{ ok: true, apps: [iosApp, playApp], notes: [{ kind: 'playNoSearch' }, { kind: 'failed', store: 'App Store', reason: 'timeout' }] }} onQuery={noop} onCountry={noop} onResult={noop} onPick={noop} onSkip={noop} />,
    );
    expect(html.match(/<li><button type="button"/g)).toHaveLength(2);
    expect(html).toMatch(/referrerpolicy="no-referrer"/i);
    expect(html).toContain('Spotify · ');
    expect(html).toContain('App Store');
    expect(html).toContain('Google Play');
    expect(html).toContain('9.2.10');
    expect(html).toContain('Google Play has no search API');
    expect(html).toContain('App Store: timed out.');
  });

  it('says nothing was found and shows search errors', () => {
    expect(renderToString(<FindStep query="zzz" country="us" result={{ ok: true, apps: [], notes: [] }} onQuery={noop} onCountry={noop} onResult={noop} onPick={noop} onSkip={noop} />)).toContain('enter it by hand');
    expect(renderToString(<FindStep query="" country="us" result={{ ok: false, error: 'tooLong' }} onQuery={noop} onCountry={noop} onResult={noop} onPick={noop} onSkip={noop} />)).toContain('That is too long for a search.');
  });

  it('a pick fills both platforms when the twin is known', () => {
    const v = inputFrom(iosApp, playApp);
    expect(v.name).toBe('Spotify: Music and Podcasts');
    expect(v.slug).toBe('spotify');
    expect(v.ios).toEqual({ enabled: true, bundleId: 'com.spotify.client', storeId: '324684580', storeUrl: 'https://apps.apple.com/app/id324684580', version: '9.2.10', minOs: '16.1' });
    expect(v.android).toMatchObject({ enabled: true, packageName: 'com.spotify.client' });
    // Without a twin, the other platform is off but keeps the id to try.
    expect(inputFrom(iosApp).android).toEqual({ enabled: false, packageName: 'com.spotify.client', storeUrl: '', version: '' });
  });

  it('confirm step shows prefilled fields and platform toggles', () => {
    const html = renderToString(<AddAppWizard apiHost="https://h" first={false} initialStep="confirm" initialValue={inputFrom(iosApp, playApp)} />);
    expect(html).toContain('Check the details');
    expect(html).toContain('value="spotify"');
    expect(html).toContain('value="324684580"');
    expect(html).toContain('value="16.1"');
    expect(html.match(/<input[^>]*type="checkbox"[^>]*checked=""/g)).toHaveLength(2);
    expect(html).toContain('Package name');
    // Labels are tied to their inputs.
    const label = html.match(/<label for="([^"]+)"[^>]*>Bundle id<\/label>/);
    expect(label).toBeTruthy();
    expect(html).toContain(`id="${label![1]}"`);
  });

  it('defaults step previews the first manifest', () => {
    const html = renderToString(<DefaultsStep value={inputFrom(iosApp)} onChange={noop} />);
    expect(html).toContain('Current version as latest (iOS 9.2.10)');
    expect(html).toContain('&quot;latest&quot;: &quot;9.2.10&quot;');
    expect(html).toContain('&quot;email&quot;: &quot;optional&quot;');
    expect(html).not.toContain('&quot;minimum&quot;');
  });

  it('done step shows the key, SDK tabs and links into the project', () => {
    const key = 'ipk_' + 'b'.repeat(36);
    const html = renderToString(
      <AddAppWizard apiHost="https://h/functions/v1/platform-api" first={false} initialStep="done" initialValue={inputFrom(iosApp)} initialCreated={{ ok: true, slug: 'spotify', name: 'Spotify', publicKey: key }} />,
    );
    expect(html).toContain(key);
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    // iOS only: Swift opens first.
    expect(html).toMatch(/id="[^"]*-tab-swift" aria-selected="true"/);
    // Every SDK is in the HTML, the others hidden until their tab is chosen.
    expect(html).toMatch(/id="[^"]*-panel-kotlin"[^>]*hidden/);
    expect(html).toContain('IautiPlatform(app: &quot;spotify&quot;)');
    expect(html).toContain('href="/p/spotify/rules"');
    expect(html).toContain('href="/p/spotify"');
  });

  it('at the plan limit it shows the limit instead of the steps', () => {
    const html = renderToString(<AddAppWizard apiHost="https://h" first={false} blocked={{ message: 'The Free plan includes 1 app. Upgrade to Pro to add more.', plansHref: '/p/spotify/billing' }} />);
    expect(html).toContain('The Free plan includes 1 app. Upgrade to Pro to add more.');
    expect(html).toContain('href="/p/spotify/billing"');
    expect(html).not.toContain('Search stores');
  });

  it('keeps the Done step when the app just created reached the plan limit', () => {
    // createApp revalidates the page; the refreshed page passes `blocked`, the wizard must stay on Done.
    const key = 'ipk_0123456789abcdef0123456789abcdef0123';
    const html = renderToString(
      <AddAppWizard apiHost="https://h" first={false} initialStep="done" initialValue={inputFrom(iosApp)} initialCreated={{ ok: true, slug: 'spotify', name: 'Spotify', publicKey: key }}
        blocked={{ message: 'The Free plan includes 1 app. Upgrade to Pro to add more.' }} />,
    );
    expect(html).toContain(key);
    expect(html).toContain('Connect your app');
    expect(html).not.toContain('The Free plan includes 1 app');
  });

  it('speaks German under /de: steps, fields, errors and the store notes', () => {
    const find = renderToString(<AddAppWizard apiHost="https://h" first />, 'de');
    expect(find).toContain('Ihre erste App hinzufügen');
    expect(find).toContain('Stores durchsuchen');
    expect(find).toMatch(/<input[^>]*aria-label="App-Name, Store-Link oder Bundle-ID"/);
    expect(find).toContain('>Österreich</option>');
    expect(find).not.toContain('Search stores');

    const confirm = renderToString(
      <AddAppWizard apiHost="https://h" first={false} initialStep="confirm" initialValue={{ ...inputFrom(iosApp), slug: '-x' }} />,
      'de',
    );
    expect(confirm).toContain('Angaben prüfen');
    expect(confirm).toContain('Bundle-ID');
    expect(confirm).toContain('Kleinbuchstaben, Ziffern und Bindestriche');

    const notes = renderToString(
      <FindStep query="x" country="de" result={{ ok: true, apps: [], notes: [{ kind: 'failed', store: 'Google Play', reason: 503 }] }} onQuery={noop} onCountry={noop} onResult={noop} onPick={noop} onSkip={noop} />,
      'de',
    );
    expect(notes).toContain('Nichts gefunden für „x“');
    expect(notes).toContain('Google Play: antwortete mit 503.');
  });
});
