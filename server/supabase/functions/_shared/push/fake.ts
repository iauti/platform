// Generated from packages/push/src/fake.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * An in-memory PushStore for tests: the same rules as the database where they matter here
 * (owner check, plan gate for cloud, idempotency keys, one claim per install and send, the weekly
 * cap across sends, invalid tokens cleared).
 */
import { PushError, type AutoCandidate, type CreateSendInput, type PushStore, type StoredProvider } from './store.ts';
import type { DeliveryResult, Recipient } from './types.ts';

export interface FakeProject {
  slug: string;
  owners: string[];
  cloudPush: boolean;
  /** Installs the audience matches (the fake does not filter by audience). */
  installs: Recipient[];
}

export function fakePushStore(projects: Record<string, FakeProject>, { now = () => Date.now(), candidates = [] as AutoCandidate[] } = {}) {
  const providers = new Map<string, StoredProvider[]>();
  const sends = new Map<string, CreateSendInput & { id: string; status: 'sending' | 'done' | 'failed'; claimed: Set<string>; results: DeliveryResult[]; error?: string }>();
  const cooldown = new Map<string, number>();
  let n = 0;
  const WEEK = 7 * 86_400_000;

  const store: PushStore = {
    async saveProvider(userId, projectId, provider, sealed, summary) {
      const p = projects[projectId];
      if (!p?.owners.includes(userId)) throw new PushError('PT403');
      if (['apns', 'fcm', 'expo'].includes(provider) && !p.cloudPush) throw new PushError('PT402');
      providers.set(projectId, [...(providers.get(projectId) ?? []).filter((x) => x.provider !== provider), { provider, secret: sealed, summary }]);
    },
    async providers(projectId) {
      return providers.get(projectId) ?? [];
    },
    async createSend(input) {
      const p = projects[input.projectId];
      if (!p) throw new PushError('PT403');
      if (input.kind === 'manual' && !(input.userId && p.owners.includes(input.userId))) throw new PushError('PT403');
      const existing = [...sends.values()].find((s) => s.projectId === input.projectId && s.idempotencyKey === input.idempotencyKey);
      if (existing) return { id: existing.id, created: false, status: existing.status, matched: p.installs.length };
      if ((input.via === 'cloud' || input.kind === 'auto') && !p.cloudPush) throw new PushError('PT402');
      const have = (providers.get(input.projectId) ?? []).map((x) => x.provider);
      if (input.via === 'cloud' ? !have.some((x) => ['apns', 'fcm', 'expo'].includes(x)) : !have.includes(input.via)) throw new PushError('PT409');
      const id = `send-${++n}`;
      sends.set(id, { ...input, id, status: 'sending', claimed: new Set(), results: [] });
      return { id, created: true, status: 'sending', matched: p.installs.length };
    },
    async sendContext(sendId) {
      const s = sends.get(sendId);
      if (!s) return null;
      return { projectId: s.projectId, projectSlug: projects[s.projectId]!.slug, via: s.via, platform: s.audience.platform, message: s.message };
    },
    async claim(sendId, limit) {
      const s = sends.get(sendId);
      if (!s || s.status !== 'sending') return [];
      const cloud = (providers.get(s.projectId) ?? []).map((x) => x.provider);
      const out: Recipient[] = [];
      for (const r of projects[s.projectId]!.installs) {
        if (out.length >= limit) break;
        const key = `${s.projectId}:${r.installId}`;
        if (s.claimed.has(r.installId) || !r.pushToken) continue;
        if ((cooldown.get(key) ?? -Infinity) > now() - WEEK) continue;
        if (s.via === 'cloud' && !cloud.includes(r.tokenType)) continue;
        cooldown.set(key, now());
        s.claimed.add(r.installId);
        out.push({ ...r, provider: s.via === 'cloud' ? r.tokenType : s.via });
      }
      return out;
    },
    async record(sendId, results) {
      const s = sends.get(sendId)!;
      s.results.push(...results);
      for (const r of results) {
        if (r.status === 'sent') continue;
        cooldown.delete(`${s.projectId}:${r.installId}`);
        if (r.status === 'invalid') {
          const install = projects[s.projectId]!.installs.find((i) => i.installId === r.installId);
          if (install) install.pushToken = '';
        }
      }
    },
    async finish(sendId, status, error) {
      const s = sends.get(sendId)!;
      if (s.status === 'sending') Object.assign(s, { status, error });
    },
    async autoCandidates() {
      return candidates;
    },
  };
  return { store, sends, providers, cooldown };
}
