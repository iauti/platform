import { describe, expect, it } from 'vitest';
import { opened } from './react-native.mock';
import { deviceStoreLinks, openStoreFromNotification, updateFromNotification } from '../src';

describe('update reminders', () => {
  it('a tapped reminder opens its store link through Linking', async () => {
    opened.length = 0;
    const data = { iauti: JSON.stringify({ type: 'update', target: '2.0.0', storeUrl: 'https://play.google.com/store/apps/details?id=a.b' }) };
    expect(await openStoreFromNotification({ data })).toBe(true);
    expect(opened).toEqual(['https://play.google.com/store/apps/details?id=a.b']);
  });

  it('without a link the fallback opens; other notifications are left alone', async () => {
    opened.length = 0;
    expect(await openStoreFromNotification({ iauti: { type: 'update' } }, 'https://apps.apple.com/app/id1')).toBe(true);
    expect(await openStoreFromNotification({ screen: 'inbox' }, 'https://apps.apple.com/app/id1')).toBe(false);
    expect(opened).toEqual(['https://apps.apple.com/app/id1']);
  });

  it("without a link or fallback this app's own App Store page opens", async () => {
    const constants = { expoConfig: { ios: { appStoreUrl: 'https://apps.apple.com/de/app/suitcase/id6836793095' } } };
    expect(deviceStoreLinks({ application: null, constants })).toEqual([
      'itms-apps://apps.apple.com/app/id6836793095',
      'https://apps.apple.com/app/id6836793095',
    ]);
    expect(deviceStoreLinks({ application: null, constants: null })).toEqual([]);
  });

  it('re-exports the parser', () => {
    expect(updateFromNotification({ iauti: { type: 'update', target: '1.1.0' } })).toEqual({ target: '1.1.0' });
  });
});
