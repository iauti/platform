import { describe, expect, it, vi } from 'vitest';
import { renderToString as render } from 'react-dom/server';
import { withIntl } from './support/intl';

vi.mock('../src/app/[locale]/(app)/p/[slug]/push/actions', () => ({
  saveProvider: vi.fn(),
  saveAutoSettings: vi.fn(),
  sendReminder: vi.fn(),
  countAudience: vi.fn(async () => ({ error: null, count: null })),
}));

const { ProviderForm } = await import('../src/app/[locale]/(app)/p/[slug]/push/provider-form');
const { AutoForm } = await import('../src/app/[locale]/(app)/p/[slug]/push/auto-form');
const { ComposeForm } = await import('../src/app/[locale]/(app)/p/[slug]/push/compose-form');

/** Server rendering separates adjacent text with <!-- -->; drop it so assertions read naturally. */
const html = (node: React.ReactNode, locale: 'en' | 'de') => render(withIntl(node, locale)).replaceAll('<!-- -->', '');

describe('push forms in German', () => {
  it('the provider form names its fields and hints in German', () => {
    const de = html(<ProviderForm project="p" slug="s" provider="expo" configured={false} />, 'de');
    expect(de).toContain('Zugriffstoken (optional)');
    expect(de).toContain('Nur wenn Sie in Expo die erweiterte Push-Sicherheit aktiviert haben.');
    expect(de).toContain('>Speichern<');
    const en = html(<ProviderForm project="p" slug="s" provider="expo" configured />, 'en');
    expect(en).toContain('Access token (optional)');
    expect(en).toContain('>Replace<');
  });

  it('the automatic reminders form', () => {
    const de = html(<AutoForm project="p" slug="s" newVersionDays={3} belowMinimumDays={null} allowed />, 'de');
    expect(de).toContain('Nach einer neuen Version');
    expect(de).toContain('aria-label="Nach einer neuen Version: Tage"');
    expect(de).toContain('Einmal täglich um 09:00 UTC');
  });

  it('the compose form: labels, placeholders and the count line', () => {
    const props = { project: 'p', slug: 's', platforms: ['ios'], defaults: { ios: { en: { title: 'Update available', body: 'Tap to update.' } } }, vias: [{ value: 'webhook' as const, label: 'Ihr Webhook' }] };
    const de = html(<ComposeForm {...props} />, 'de');
    expect(de).toContain('Senden über');
    expect(de).toContain('Installationen, die laut Ihren Regeln aktualisieren müssen');
    expect(de).toContain('aria-label="Titel (en)"');
    expect(de).toContain('Wird gezählt…');
    // The push text itself is what app users get: it stays as written in the rules.
    expect(de).toContain('value="Update available"');
    expect(html(<ComposeForm {...props} platforms={[]} />, 'de')).toContain('Veröffentlichen Sie zuerst Update-Regeln');
  });
});
