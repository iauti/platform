import { describe, expect, it, vi } from 'vitest';
import { renderToString as render } from 'react-dom/server';
import { withIntl } from './support/intl';

/** Server rendering separates adjacent text with <!-- -->; drop it so assertions read naturally. */
const renderIn = (locale: 'en' | 'de', node: React.ReactNode) => render(withIntl(node, locale)).replaceAll('<!-- -->', '');

vi.mock('../src/app/[locale]/(app)/p/[slug]/settings/actions', () => ({ savePreferences: vi.fn(), inviteMember: vi.fn(), renameProject: vi.fn() }));

const { NotificationsForm } = await import('../src/app/[locale]/(app)/p/[slug]/settings/notifications-form');
const { InviteForm } = await import('../src/app/[locale]/(app)/p/[slug]/settings/invite-form');
const { RenameForm } = await import('../src/app/[locale]/(app)/p/[slug]/settings/rename-form');

describe('settings forms', () => {
  it('notifications in German: each topic labelled, the form lists what it showed', () => {
    const html = renderIn('de', <NotificationsForm project="p1" slug="demo" topics={['feedback', 'replies', 'usage']} values={{ feedback: true, replies: false, usage: true }} />);
    expect(html).toContain('Neues Feedback');
    expect(html).toContain('Antworten von Nutzern');
    expect(html).toContain('Warnungen zum Installationslimit');
    expect(html).toContain('>Speichern<');
    expect(html).toContain('value="feedback,replies,usage"');
    expect(html).not.toContain('New feedback');
  });

  it('notifications in English', () => {
    const html = renderIn('en', <NotificationsForm project="p1" slug="demo" topics={['feedback', 'replies']} values={{}} />);
    expect(html).toContain('New feedback');
    expect(html).not.toContain('Install limit warnings');
    expect(html).toContain('>Save<');
  });

  it('invite and rename in German', () => {
    const invite = renderIn('de', <InviteForm project="p1" slug="demo" />);
    expect(invite).toContain('aria-label="E-Mail-Adresse zum Einladen"');
    expect(invite).toContain('>Einladen<');
    const rename = renderIn('de', <RenameForm project="p1" slug="demo" name="Demo" />);
    expect(rename).toContain('>Speichern<');
  });
});
