// Generated from packages/push/src/auto.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Automatic reminders (Pro): once a day, for each platform whose current `latest` (or raised
 * `minimum`) has been out for the owner's number of days, one send to the outdated installs,
 * keyed `auto:<kind>:<platform>:<version>` so each version is reminded once. The weekly cap
 * still applies per install. Text: the platform's update message.
 */
import { messageFromManifest } from './message.ts';
import type { SendSummary } from './send.ts';
import type { AutoCandidate, PushStore } from './store.ts';
import type { Audience } from './types.ts';

export interface AutoResult {
  candidates: number;
  started: number;
  sent: number;
  failed: number;
  invalid: number;
  errors: number;
}

export const autoKey = (c: AutoCandidate) => `auto:${c.kind}:${c.platform}:${c.version}`;

export const autoAudience = (c: AutoCandidate): Audience =>
  c.kind === 'new_version' ? { platform: c.platform, outcomes: ['recommended', 'required'] } : { platform: c.platform, below: c.version };

export async function runAutoReminders(deps: { store: PushStore; deliver(sendId: string): Promise<SendSummary>; log?: (event: string, fields: Record<string, string | number>) => void }): Promise<AutoResult> {
  const result: AutoResult = { candidates: 0, started: 0, sent: 0, failed: 0, invalid: 0, errors: 0 };
  const candidates = await deps.store.autoCandidates();
  result.candidates = candidates.length;
  for (const c of candidates) {
    try {
      const send = await deps.store.createSend({
        userId: null,
        projectId: c.projectId,
        idempotencyKey: autoKey(c),
        kind: 'auto',
        via: 'cloud',
        audience: autoAudience(c),
        message: messageFromManifest(c.message),
      });
      if (send.status !== 'sending') continue;
      result.started += 1;
      const s = await deps.deliver(send.id);
      result.sent += s.sent;
      result.failed += s.failed;
      result.invalid += s.invalid;
    } catch (err) {
      result.errors += 1;
      deps.log?.('push.auto.error', { code: String((err as { code?: string }).code ?? 'error') });
    }
  }
  return result;
}
