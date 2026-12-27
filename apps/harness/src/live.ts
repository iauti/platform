/**
 * The live client: the same SDK as an app ships, against IAUTI Platform Cloud with the
 * "Platform Harness" project. Unlike the scenarios it uses the network, the real device facts
 * (version 1.0.0 from app.json) and whatever the dashboard publishes for that project.
 */
import { createPlatform, feedback, memoryStorage, notices, updates, type KeyValueStorage, type Plugin } from '@iauti/platform';
import { platformCloud } from '@iauti/platform-cloud';

/** The Platform Harness project's public key: safe to ship, like any app's. Override per build. */
export const LIVE_KEY = process.env.EXPO_PUBLIC_HARNESS_KEY || 'ipk_8c83f54dd95f8eb0891fd6b4509d76d8e710';
/** A self-hosted or staging server instead of the hosted cloud. */
export const LIVE_HOST = process.env.EXPO_PUBLIC_HARNESS_HOST || undefined;

export function buildLiveClient(platform: (storage: KeyValueStorage) => Plugin, key: string = LIVE_KEY, storage: KeyValueStorage = memoryStorage()) {
  return createPlatform({ app: 'harness' })
    .use(platform(storage))
    .use(platformCloud({ key, host: LIVE_HOST }))
    .with(updates())
    .with(notices())
    .with(feedback());
}
export type LiveOps = ReturnType<typeof buildLiveClient>;
