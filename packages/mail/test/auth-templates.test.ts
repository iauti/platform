import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { authTemplates } from '../src';

const dir = new URL('../../../server/supabase/templates/', import.meta.url);
const config = readFileSync(new URL('../../../server/supabase/config.toml', import.meta.url), 'utf8');

describe('Supabase Auth mail templates (server/supabase/templates)', () => {
  if (process.env.WRITE_AUTH_TEMPLATES) for (const t of authTemplates) writeFileSync(new URL(t.file, dir), t.html);

  it.each(authTemplates.map((t) => [t.file, t] as const))('%s is current (pnpm --filter @iauti/platform-mail generate)', (_, t) => {
    expect(readFileSync(new URL(t.file, dir), 'utf8')).toBe(t.html);
    expect(t.html).toContain('href="{{ .ConfirmationURL }}"');
    expect(t.html).not.toContain('confirmation.invalid');
  });

  it('config.toml points at them with the same subjects', () => {
    for (const t of authTemplates) {
      expect(config).toContain(`content_path = "./supabase/templates/${t.file}"`);
      expect(config).toContain(`subject = "${t.subject}"`);
    }
  });
});
