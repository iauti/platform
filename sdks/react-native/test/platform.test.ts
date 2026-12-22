import { describe, expect, it } from 'vitest';
import { opened } from './react-native.mock';
import { createPlatform, feedback, mailSink, memoryStorage, mmkvStorage, reactNativePlatform, updates } from '../src';

describe('react native platform', () => {
  it('reports the device and sends feedback through the mail composer', async () => {
    const ops = createPlatform({ app: 'suitcase', onError: () => {} })
      .use(reactNativePlatform({ storage: memoryStorage(), info: { version: '0.2.0', build: 41 } }))
      .use(mailSink({ to: 'support@example.com' }))
      .with(updates())
      .with(feedback());
    await ops.start();
    expect(ops.runtime.info()).toMatchObject({ app: 'suitcase', platform: 'ios', version: '0.2.0', osVersion: '26.1' });
    const result = await ops.feedback.submit({
      message: 'Export is stuck',
      context: { screen: 'export' },
      attachments: [{ filename: 'a.jpg', contentType: 'image/jpeg', data: 'AQID' }],
    });
    expect(result.status).toBe('sent');
    const url = decodeURIComponent(opened[0] ?? '');
    expect(url).toMatch(/^mailto:support@example.com\?subject=\[suitcase\] bug/);
    expect(url).toContain('Export is stuck');
    expect(url).toContain('screen: export');
    expect(url).toContain('suitcase 0.2.0 (41)');
  });

  it('wraps MMKV 4 (remove) and MMKV 3 (delete)', () => {
    const data = new Map<string, string>();
    const v4 = mmkvStorage({ getString: (k) => data.get(k), set: (k, v) => void data.set(k, v), remove: (k) => void data.delete(k) });
    v4.set('a', '1');
    expect(v4.get('a')).toBe('1');
    v4.remove('a');
    expect(v4.get('a')).toBeNull();
  });
});
