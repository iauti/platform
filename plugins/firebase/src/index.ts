/**
 * Firebase, when the app already has it. No dependency on firebase / @react-native-firebase:
 * pass the instances. The shapes below match @react-native-firebase directly; for the modular
 * web SDK, wrap the functions (see docs/plugins/firebase.md).
 */
import { definePlugin, retryable, type FeedbackReport, type Plugin } from '@iauti/platform';

/** `remoteConfig()` from @react-native-firebase/remote-config. */
export interface RemoteConfigLike {
  fetchAndActivate(): Promise<boolean>;
  getValue(key: string): { asString(): string };
}

/** `firestore()` from @react-native-firebase/firestore. */
export interface FirestoreLike {
  collection(path: string): { doc(id: string): { set(data: Record<string, unknown>): Promise<unknown> } };
}

/** `storage()` from @react-native-firebase/storage. */
export interface StorageLike {
  ref(path: string): {
    putString(data: string, format: 'base64', metadata?: { contentType?: string }): PromiseLike<unknown>;
    getDownloadURL?(): Promise<string>;
  };
}

/** The manifest from one Remote Config parameter holding the manifest JSON. */
export function firebaseRemoteConfig(
  remoteConfig: RemoteConfigLike,
  options: { param?: string; fetch?: boolean } = {},
): Plugin {
  const param = options.param ?? 'platform_manifest';
  return definePlugin({
    name: 'firebase-remote-config',
    provides: {
      configSource: {
        name: 'firebase-remote-config',
        async load() {
          if (options.fetch !== false) await remoteConfig.fetchAndActivate();
          const value = remoteConfig.getValue(param).asString();
          return value ? value : null;
        },
      },
    },
  });
}

/** Firebase errors that mean "try again later". */
const TRANSIENT = /unavailable|deadline-exceeded|resource-exhausted|network|retry-limit/i;

/**
 * Reports into a Firestore collection, one document per report id (so retries overwrite, never
 * duplicate). Your security rules must allow `create` on that collection; see the docs.
 */
export function firestoreSink(
  firestore: FirestoreLike,
  options: { collection?: string; acceptsAttachments?: boolean } = {},
): Plugin {
  const collection = options.collection ?? 'platform_reports';
  return definePlugin({
    name: 'firestore',
    provides: {
      feedbackSink: {
        name: 'firestore',
        acceptsAttachments: options.acceptsAttachments ?? true,
        async submit(report: FeedbackReport) {
          try {
            await firestore.collection(collection).doc(report.id).set({ ...report, status: 'new' });
          } catch (err) {
            const code = (err as { code?: string }).code ?? String(err);
            throw TRANSIENT.test(code) ? retryable(err) : err;
          }
        },
      },
    },
  });
}

/** Screenshots into Firebase Storage under `platform/reports/<id>/`. */
export function firebaseStorageAttachments(storage: StorageLike, options: { prefix?: string } = {}): Plugin {
  const prefix = options.prefix ?? 'platform/reports';
  return definePlugin({
    name: 'firebase-storage',
    provides: {
      attachmentStore: {
        name: 'firebase-storage',
        async upload(attachment, report) {
          const path = `${prefix}/${report.id}/${attachment.filename}`;
          const ref = storage.ref(path);
          try {
            await ref.putString(attachment.data ?? '', 'base64', { contentType: attachment.contentType });
          } catch (err) {
            throw retryable(err);
          }
          return { url: (await ref.getDownloadURL?.().catch(() => null)) ?? `gs://${path}` };
        },
      },
    },
  });
}
