import { describe, expect, it } from 'vitest';
import { isRetryable, type Attachment, type FeedbackReport } from '@iauti/platform';
import { firebaseRemoteConfig, firebaseStorageAttachments, firestoreSink, type FirestoreLike } from '../src';

const info = { app: 'x', platform: 'android', version: '1.0.0', locale: 'en' } as never;
const report = { id: 'report-0001', message: 'hi' } as FeedbackReport;
const shot: Attachment = { filename: 'a.jpg', contentType: 'image/jpeg', data: 'AQID' } as Attachment;

describe('firebaseRemoteConfig', () => {
  it('reads the named parameter and fetches first by default', async () => {
    const asked: string[] = [];
    let fetched = 0;
    const source = firebaseRemoteConfig(
      { fetchAndActivate: async () => (fetched++, true), getValue: (k) => (asked.push(k), { asString: () => '{"schemaVersion":1}' }) },
      { param: 'my_manifest' },
    ).provides!.configSource!;
    expect(await source.load(info)).toBe('{"schemaVersion":1}');
    expect(asked).toEqual(['my_manifest']);
    expect(fetched).toBe(1);
  });

  it('fetch: false reads the activated values only; an empty parameter is no manifest', async () => {
    let fetched = 0;
    const source = firebaseRemoteConfig({ fetchAndActivate: async () => (fetched++, true), getValue: () => ({ asString: () => '' }) }, { fetch: false })
      .provides!.configSource!;
    expect(await source.load(info)).toBeNull();
    expect(fetched).toBe(0);
  });

  it('a failed fetch surfaces, so the SDK falls back to its cached manifest', async () => {
    const source = firebaseRemoteConfig({ fetchAndActivate: async () => Promise.reject(new Error('offline')), getValue: () => ({ asString: () => '{}' }) })
      .provides!.configSource!;
    await expect(source.load(info)).rejects.toThrow('offline');
  });
});

describe('firestoreSink', () => {
  const sink = (set: (data: Record<string, unknown>) => Promise<unknown>, collection?: string) => {
    const paths: string[] = [];
    const firestore: FirestoreLike = { collection: (c) => ({ doc: (id) => (paths.push(`${c}/${id}`), { set }) }) };
    const s = firestoreSink(firestore, collection ? { collection } : {}).provides!.feedbackSink!;
    return { s: Array.isArray(s) ? s[0]! : s, paths };
  };

  it('writes one document per report id into the chosen collection', async () => {
    let written: Record<string, unknown> | undefined;
    const { s, paths } = sink(async (d) => void (written = d), 'feedback');
    await s.submit(report);
    expect(paths).toEqual(['feedback/report-0001']);
    expect(written).toMatchObject({ id: 'report-0001', message: 'hi', status: 'new' });
  });

  it('network errors are retried later; permission errors are final', async () => {
    const fail = (code: string) => sink(async () => Promise.reject(Object.assign(new Error(code), { code }))).s;
    for (const code of ['firestore/unavailable', 'firestore/deadline-exceeded', 'firestore/resource-exhausted']) {
      const err = await fail(code).submit(report).catch((e: unknown) => e);
      expect(isRetryable(err)).toBe(true);
    }
    const denied = await fail('firestore/permission-denied').submit(report).catch((e: unknown) => e);
    expect(isRetryable(denied)).toBe(false);
  });
});

describe('firebaseStorageAttachments', () => {
  it('uploads under the prefix and falls back to a gs:// path without a download URL', async () => {
    const put: { path: string; type?: string }[] = [];
    const store = firebaseStorageAttachments(
      { ref: (path) => ({ putString: async (_d, _f, meta) => void put.push({ path, type: meta?.contentType }) }) },
      { prefix: 'bugs' },
    ).provides!.attachmentStore!;
    expect(await store.upload(shot, report)).toEqual({ url: 'gs://bugs/report-0001/a.jpg' });
    expect(put).toEqual([{ path: 'bugs/report-0001/a.jpg', type: 'image/jpeg' }]);
  });

  it('a failed upload is retried later; a failed download URL still stores the file', async () => {
    const failing = firebaseStorageAttachments({ ref: () => ({ putString: async () => Promise.reject(new Error('net')) }) }).provides!.attachmentStore!;
    expect(isRetryable(await failing.upload(shot, report).catch((e: unknown) => e))).toBe(true);
    const noUrl = firebaseStorageAttachments({
      ref: () => ({ putString: async () => undefined, getDownloadURL: async () => Promise.reject(new Error('rules')) }),
    }).provides!.attachmentStore!;
    expect(await noUrl.upload(shot, report)).toEqual({ url: 'gs://platform/reports/report-0001/a.jpg' });
  });
});
