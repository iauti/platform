import { describe, expect, it } from 'vitest';
import { createPlatform, feedback, memoryPlatform, updates } from '@iauti/platform';
import { firebaseRemoteConfig, firebaseStorageAttachments, firestoreSink, type FirestoreLike } from '../src';

describe('firebase plugins', () => {
  it('remote config manifest, firestore reports by id, storage uploads', async () => {
    const docs = new Map<string, Record<string, unknown>>();
    const uploads: string[] = [];
    let failOnce = true;
    const firestore: FirestoreLike = {
      collection: (c) => ({
        doc: (id) => ({
          set: async (data) => {
            if (failOnce) {
              failOnce = false;
              throw Object.assign(new Error('offline'), { code: 'firestore/unavailable' });
            }
            docs.set(`${c}/${id}`, data);
          },
        }),
      }),
    };
    let now = 0;
    const ops = createPlatform({ app: 'x', onError: () => {}, now: () => now })
      .use(memoryPlatform({ platform: 'android', version: '1.0.0' }))
      .use(
        firebaseRemoteConfig({
          fetchAndActivate: async () => true,
          getValue: () => ({ asString: () => JSON.stringify({ schemaVersion: 1, platforms: { android: { minimum: '1.1.0' } } }) }),
        }),
      )
      .use(firestoreSink(firestore))
      .use(firebaseStorageAttachments({ ref: (p) => ({ putString: async () => void uploads.push(p), getDownloadURL: async () => `https://fs/${p}` }) }))
      .with(updates())
      .with(feedback());
    await ops.start();
    expect(ops.updates.get()).toMatchObject({ outcome: 'required', blocking: true });
    const first = await ops.feedback.submit({ message: 'hi', attachments: [{ filename: 'a.jpg', contentType: 'image/jpeg', data: 'AQID' }] });
    expect(first.status).toBe('queued');
    now += 60_000;
    await ops.feedback.flush();
    const id = (first as { id: string }).id;
    expect(docs.get(`platform_reports/${id}`)).toMatchObject({ message: 'hi', status: 'new', attachments: [{ url: `https://fs/platform/reports/${id}/a.jpg` }] });
    expect(uploads).toHaveLength(1);
  });
});
