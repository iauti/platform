// Generated from packages/push/src/send.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The send loop: claim a batch (the database applies the weekly cap), give each install its
 * text and payload, hand the batch to its provider, record the results, repeat. It stops at the
 * deadline with the send still `sending`; calling it again (the same idempotency key) carries on
 * with the installs not claimed yet. Counts only in logs, never tokens or text.
 */
import { pickText, updatePayload } from './message.ts';
import type { PushStore } from './store.ts';
import type { DeliveryResult, Outgoing, Provider, Recipient, Sender } from './types.ts';

export interface SendSummary {
  sendId: string;
  status: 'sending' | 'done' | 'failed';
  claimed: number;
  sent: number;
  failed: number;
  invalid: number;
}

export interface DeliverDeps {
  store: PushStore;
  /** The project's senders, built from its decrypted credentials. */
  senders(projectId: string): Promise<Map<Provider, Sender>>;
  now?: () => number;
  /** Stop claiming after this time (ms since epoch). */
  deadline?: number;
  batchSize?: number;
}

const code = (err: unknown) => String((err as { code?: string })?.code ?? (err as Error)?.name ?? 'error').slice(0, 64);

export function outgoing(r: Recipient, message: Parameters<typeof pickText>[0]): Outgoing {
  return { recipient: r, text: pickText(message, r.locale), data: updatePayload(r.target, r.storeUrl) };
}

export async function deliverSend(deps: DeliverDeps, sendId: string): Promise<SendSummary> {
  const now = deps.now ?? Date.now;
  const summary: SendSummary = { sendId, status: 'sending', claimed: 0, sent: 0, failed: 0, invalid: 0 };
  const ctx = await deps.store.sendContext(sendId);
  if (!ctx) {
    summary.status = 'failed';
    return summary;
  }
  let senders: Map<Provider, Sender>;
  try {
    senders = await deps.senders(ctx.projectId);
  } catch (err) {
    await deps.store.finish(sendId, 'failed', code(err));
    summary.status = 'failed';
    return summary;
  }
  for (;;) {
    if (deps.deadline && now() > deps.deadline) return summary;
    const batch = await deps.store.claim(sendId, deps.batchSize ?? 500);
    if (!batch.length) break;
    summary.claimed += batch.length;
    const groups = new Map<Provider, Outgoing[]>();
    for (const r of batch) groups.set(r.provider, [...(groups.get(r.provider) ?? []), outgoing(r, ctx.message)]);
    const results: DeliveryResult[] = [];
    for (const [provider, items] of groups) {
      const sender = senders.get(provider);
      if (!sender) {
        results.push(...items.map((o) => ({ installId: o.recipient.installId, status: 'failed' as const, error: 'no_provider' })));
        continue;
      }
      try {
        const out = await sender.send(items, { sendId, projectSlug: ctx.projectSlug, message: ctx.message });
        const seen = new Set(out.map((r) => r.installId));
        results.push(...out, ...items.filter((o) => !seen.has(o.recipient.installId)).map((o) => ({ installId: o.recipient.installId, status: 'failed' as const, error: 'no_result' })));
      } catch (err) {
        results.push(...items.map((o) => ({ installId: o.recipient.installId, status: 'failed' as const, error: code(err) })));
      }
    }
    await deps.store.record(sendId, results);
    for (const r of results) summary[r.status] += 1;
  }
  await deps.store.finish(sendId, 'done');
  summary.status = 'done';
  return summary;
}
