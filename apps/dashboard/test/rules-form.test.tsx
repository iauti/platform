import { describe, expect, it, vi } from 'vitest';
import { renderToString as render } from 'react-dom/server';
import { withIntl } from './support/intl';

/** Server rendering separates adjacent text with <!-- -->; drop it so assertions read naturally. */
const renderToString = (node: React.ReactNode, locale: 'en' | 'de' = 'en') => render(withIntl(node, locale)).replaceAll('<!-- -->', '');

vi.mock('../src/i18n/navigation', () => ({ useRouter: () => ({ refresh() {} }), Link: (p: { href: string; children: React.ReactNode }) => <a href={p.href}>{p.children}</a> }));
const { Preview, sdkText } = await import('../src/app/[locale]/(app)/p/[slug]/rules/form/preview');
vi.mock('../src/app/[locale]/(app)/p/[slug]/rules/actions', () => ({ publishManifest: vi.fn(), lookupAppStore: vi.fn() }));

const { ManifestEditor } = await import('../src/app/[locale]/(app)/p/[slug]/rules/manifest-editor');
const { PlatformsSection } = await import('../src/app/[locale]/(app)/p/[slug]/rules/form/platforms');
const { RulesSection, NoticesSection } = await import('../src/app/[locale]/(app)/p/[slug]/rules/form/rules');
const { FeedbackSection, ReviewSection } = await import('../src/app/[locale]/(app)/p/[slug]/rules/form/settings');
const { ConditionEditor } = await import('../src/app/[locale]/(app)/p/[slug]/rules/form/condition-editor');

const manifest = {
  schemaVersion: 1,
  app: 'suitcase',
  platforms: {
    ios: { minimum: '0.1.0', latest: '0.2.0', storeUrl: 'https://apps.apple.com/app/id6836793095', skip: ['0.1.9'], message: { en: { title: 'Update available', body: 'New things' } } },
    android: { latest: '0.3.0', storeUrl: 'https://play.google.com/store/apps/details?id=com.a.b' },
  },
  rules: [{ id: 'kill', outcome: 'block', when: { platform: 'ios', version: { eq: '0.1.4' } } }],
  notices: [{ id: 'm', style: 'sheet', dismissible: false, text: { en: { title: 'Maintenance' } }, when: { window: { until: '2026-12-24T00:00:00Z' } } }],
  feedback: { shake: true, kinds: ['bug', 'idea'] },
  review: { cooldownDays: 90, moments: [{ id: 'export_done', minSessions: 3 }] },
};
const noop = () => {};

describe('rules form renders', () => {
  it('the editor with preview and history', () => {
    const html = renderToString(
      <ManifestEditor project="p" slug="suitcase" live={{ manifest, revision: 3, updated_at: '2026-12-22T10:00:00Z' }} history={[{ revision: 3, published_at: '2026-12-22T10:00:00Z', published_by: 'u', manifest }]} userId="u" members={{}} versions={{ ios: ['0.2.1', '0.1.0'] }} />,
    );
    expect(html).toContain('Platforms &amp; stores');
    expect(html).toContain('Publish revision 4');
    expect(html).toContain('Try it: what does this user see?');
    expect(html).toContain('English');
    expect(html).toContain('en · fallback');
    expect(html).toContain('+ Add language…');
  });
  it('platforms with store ids and the newest seen version', () => {
    const html = renderToString(<PlatformsSection platforms={manifest.platforms} locale="de" seen={{ ios: '0.2.1' }} versions={{ ios: ['0.2.1'] }} onChange={noop} />);
    expect(html).toContain('6836793095');
    expect(html).toContain('com.a.b');
    expect(html).toContain('Newest seen in check-ins: 0.2.1');
    expect(html).toContain('Not translated');
    expect(html).toContain('+ macOS');
  });
  it('a plain message edits as plain text, a formatted one with the rich editor', () => {
    const plain = renderToString(<PlatformsSection platforms={{ ios: manifest.platforms.ios }} locale="en" seen={{}} versions={{}} onChange={noop} />);
    expect(plain).toContain('<textarea');
    expect(plain).toMatch(/aria-checked="true"[^>]*>Plain</);
    const rich = renderToString(<PlatformsSection platforms={{ ios: { ...manifest.platforms.ios, format: 'markdown' } }} locale="en" seen={{}} versions={{}} onChange={noop} />);
    expect(rich).not.toContain('<textarea');
    expect(rich).toMatch(/aria-checked="true"[^>]*>Formatted</);
    expect(rich).toContain('its own dialog');
  });
  it('rules, notices, feedback, review and every condition kind', () => {
    expect(renderToString(<RulesSection rules={manifest.rules} locale="en" platforms={['ios']} onChange={noop} />)).toContain('when iOS · version = 0.1.4');
    expect(renderToString(<NoticesSection notices={manifest.notices} locale="en" platforms={['ios']} onChange={noop} />)).toContain('Maintenance');
    expect(renderToString(<FeedbackSection value={manifest.feedback} platforms={[]} onChange={noop} />)).toContain('Shake to report');
    expect(renderToString(<FeedbackSection value={manifest.feedback} platforms={[]} onChange={noop} />)).toContain('Ask after an error');
    const triggers = renderToString(<FeedbackSection value={{ triggers: { shake: { action: 'form', screenshot: 'attach', userCanDisable: true } } }} platforms={[]} onChange={noop} />);
    for (const text of ['Screenshot to report', 'Open the form straight away', 'Attach the screen (user can remove it)', 'Users can turn shake-to-report off']) expect(triggers).toContain(text);
    expect(renderToString(<ReviewSection value={manifest.review} platforms={[]} onChange={noop} />)).toContain('export_done');
    const all = { platform: ['ios', 'android'], version: { gte: '0.1.0', lt: '0.2.0' }, build: { in: [40, 41] }, os: { lt: '17' }, rollout: 25, region: ['AT'], installSource: ['testflight'], window: { from: '2026-12-01T00:00:00Z' }, facts: [{ fact: 'plan', in: ['pro'] }, { fact: 'beta', exists: false }], installAllowlist: ['a'.repeat(64)] };
    const html = renderToString(<ConditionEditor value={all} platforms={['ios', 'android']} onChange={noop} />);
    expect(html).toContain('🇦🇹');
    expect(html).toContain('Austria');
    expect(html).toContain('TestFlight');
    for (const label of ['Platform', 'App version', 'Build number', 'OS version', 'Rollout %', 'Country', 'Installed from', 'Date range', 'App value (fact)', 'Specific installs']) expect(html).toContain(label);
  });
});

describe('rules form in German', () => {
  const editor = (
    <ManifestEditor project="p" slug="suitcase" live={{ manifest, revision: 3, updated_at: '2026-12-22T10:00:00Z' }} history={[{ revision: 3, published_at: '2026-12-22T10:00:00Z', published_by: 'u', manifest }]} userId="u" members={{}} versions={{ ios: ['0.2.1'] }} />
  );
  it('the editor, language bar, preview and history', () => {
    const html = renderToString(editor, 'de');
    for (const text of ['Plattformen &amp; Stores', 'Revision 4 veröffentlichen', 'Ausprobieren: Was sieht dieser Nutzer?', 'Englisch', 'en · Fallback', '+ Sprache hinzufügen…', 'Verlauf', 'Mindestversion (darunter Pflicht-Update)', 'Store-Link', 'App-Store-ID'])
      expect(html).toContain(text);
    expect(html).not.toContain('Publish revision');
  });
  it('rules, notices, conditions and settings', () => {
    expect(renderToString(<RulesSection rules={manifest.rules} locale="en" platforms={['ios']} onChange={noop} />, 'de')).toContain('wenn iOS · Version = 0.1.4');
    expect(renderToString(<RulesSection rules={manifest.rules} locale="en" platforms={['ios']} onChange={noop} />, 'de')).toContain('Sperren');
    expect(renderToString(<NoticesSection notices={manifest.notices} locale="en" platforms={[]} onChange={noop} />, 'de')).toContain('Sheet');
    const cond = renderToString(<ConditionEditor value={{ region: ['AT'], installSource: ['dev'], rollout: 5 }} platforms={[]} onChange={noop} />, 'de');
    for (const text of ['Österreich', 'Land', 'Installiert aus', 'Entwicklungs-Build', '+ Bedingung hinzufügen…']) expect(cond).toContain(text);
    const fb = renderToString(<FeedbackSection value={manifest.feedback} platforms={[]} onChange={noop} />, 'de');
    for (const text of ['Schütteln zum Melden', 'Fehler', 'Idee']) expect(fb).toContain(text);
    expect(renderToString(<ReviewSection value={manifest.review} platforms={[]} onChange={noop} />, 'de')).toContain('Store-Bewertungsdialog');
  });
  it('the preview, with the SDK default text in the previewed language', () => {
    const html = renderToString(<Preview draft={manifest} platforms={['ios']} locales={['en', 'de']} />, 'de');
    expect(html).toContain('Geben Sie eine App-Version ein');
    expect(sdkText('de-AT').title.recommended).toBe('Update verfügbar');
    expect(sdkText('de').body.recommended).toBe('Eine neue Version mit den neuesten Korrekturen und Verbesserungen ist verfügbar.');
    expect(sdkText('fr').update).toBe('Update');
  });
});
