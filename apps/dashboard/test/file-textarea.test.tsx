import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { withIntl } from './support/intl';

vi.mock('../src/app/[locale]/(app)/p/[slug]/push/actions', () => ({ saveProvider: vi.fn() }));

const { readTextFile, MAX_TEXT_FILE_BYTES } = await import('../src/components/ui');
const { keyIdFromP8Name, PROVIDER_INFO } = await import('../src/lib/push');
const { ProviderForm } = await import('../src/app/[locale]/(app)/p/[slug]/push/provider-form');

const file = (name: string, text: string, size = text.length) => ({ name, size, text: async () => text });

describe('FileTextarea', () => {
  it('reads a text file, trimmed', async () => {
    expect(await readTextFile(file('AuthKey_ABC123DEFG.p8', '\n-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----\n'))).toEqual({
      text: '-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----',
    });
  });

  it('refuses large and binary files', async () => {
    expect(await readTextFile(file('big.json', '{}', MAX_TEXT_FILE_BYTES + 1))).toEqual({ error: 'tooLarge', name: 'big.json', kb: 64 });
    expect(await readTextFile(file('key.p12', 'ab\u0000cd'))).toEqual({ error: 'notText', name: 'key.p12', kb: 64 });
  });

  it('takes the key id from an Apple key file name', () => {
    expect(keyIdFromP8Name('AuthKey_ABC123DEFG.p8')).toBe('ABC123DEFG');
    expect(keyIdFromP8Name('authkey_abc123defg.P8')).toBe('ABC123DEFG');
    expect(keyIdFromP8Name('key.p8')).toBeNull();
  });

  it('the APNs and FCM forms offer an upload next to the text field', () => {
    expect(PROVIDER_INFO.apns.fields.find((f) => f.name === 'p8')?.accept).toContain('.p8');
    expect(PROVIDER_INFO.fcm.fields[0]?.accept).toContain('.json');
    for (const provider of ['apns', 'fcm'] as const) {
      const html = renderToString(withIntl(<ProviderForm project="p" slug="s" provider={provider} configured={false} />));
      expect(html).toContain('Upload file');
      expect(html).toMatch(/<textarea[^>]*name="(p8|serviceAccount)"/);
      expect(html).toMatch(/<input type="file"[^>]*accept="[^"]+"/);
    }
  });
});
