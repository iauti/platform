import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ELSE, END, IF_DE, authTemplates } from '../src';

const dir = new URL('../../../server/supabase/templates/', import.meta.url);
const config = readFileSync(new URL('../../../server/supabase/config.toml', import.meta.url), 'utf8');

describe('Supabase Auth mail templates (server/supabase/templates)', () => {
  if (process.env.WRITE_AUTH_TEMPLATES) for (const t of authTemplates) writeFileSync(new URL(t.file, dir), t.html);

  it.each(authTemplates.map((t) => [t.file, t] as const))('%s is current (pnpm --filter @iauti/platform-mail generate)', (_, t) => {
    expect(readFileSync(new URL(t.file, dir), 'utf8')).toBe(t.html);
    expect(t.html).toContain(`href="${t.link}"`);
    expect(t.html).not.toContain('confirmation.invalid');
  });

  it('the sign-in mail shows the code and links to /auth/confirm with the hashed token', () => {
    const t = authTemplates.find((x) => x.file === 'magic-link.html')!;
    expect(t.subject).toContain('{{ .Token }}');
    expect(t.html).toContain('>{{ .Token }}</p>');
    expect(t.html).toContain('href="{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=email"');
    expect(t.html).not.toContain('ConfirmationURL');
  });

  it('each file holds the German and the English mail, picked by the user metadata locale', () => {
    for (const t of authTemplates) {
      expect(t.html.startsWith(IF_DE)).toBe(true);
      expect(t.html.endsWith(END)).toBe(true);
      const [de, en] = t.html.slice(IF_DE.length, -END.length).split(ELSE);
      expect(de).toContain('<html lang="de">');
      expect(en).toContain('<html lang="en">');
      expect(t.subject).toMatch(/^\{\{ if .*\{\{ else \}\}.*\{\{ end \}\}$/);
    }
    const magic = authTemplates.find((x) => x.file === 'magic-link.html')!;
    expect(magic.html).toContain('Bei IAUTI Platform anmelden');
    expect(magic.subject).toContain('{{ .Token }} ist Ihr Anmeldecode');
  });

  it('config.toml points at them with the same subjects', () => {
    for (const t of authTemplates) {
      expect(config).toContain(`content_path = "./supabase/templates/${t.file}"`);
      expect(config).toContain(`subject = "${t.subject}"`);
    }
  });
});
