// Generated from packages/notifications/src/ledger.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Sent-mail ledger: every delivery has a key (what kind of mail, about what, for which period),
 * claimed before sending. Two triggers racing for the same mail (a webhook delivered twice at
 * once, checkout.session.completed and subscription.updated both turning Pro on, the daily usage
 * job running twice) claim the same key; only one wins and sends. A failed send releases its
 * key, so the next trigger can try again.
 */
import type { Delivery } from './decide.ts';
import type { RpcClient } from './directory.ts';
import type { DomainEvent } from './events.ts';

export interface MailLedger {
  /** Records `key`; true when this call recorded it (send), false when it was there (skip). */
  claim(key: string, kind: string): Promise<boolean>;
  /** Forgets `key` after a failed send. */
  release(key: string): Promise<void>;
}

const day = (now: Date) => now.toISOString().slice(0, 10);
const month = (now: Date) => now.toISOString().slice(0, 7);

/**
 * The idempotency key of one delivery, or null when the event has nothing to dedupe on. Periods
 * are UTC: a plan change or failed payment mails once a day per account, usage once a month per
 * level, feedback once per report and member, a reply once per message and member, the welcome
 * (contract confirmation) once per subscription.
 */
export function deliveryKey(event: DomainEvent, delivery: Pick<Delivery, 'channel' | 'recipient'>, now: Date): string | null {
  const to = `${delivery.channel}:${delivery.recipient.userId}`;
  switch (event.type) {
    case 'feedback.received':
      return `feedback-received:${event.projectId}:${event.reportId}:${to}`;
    case 'thread.replied':
      return event.messageId ? `thread-replied:${event.projectId}:${event.reportId}:${event.messageId}:${to}` : null;
    case 'billing.plan_changed':
      return `plan-changed:${event.accountId}:${event.fromPlan}>${event.toPlan}:${day(now)}:${to}`;
    case 'billing.pro_started':
      return `pro-welcome:${event.accountId}:${event.subscriptionId}:${to}`;
    case 'billing.payment_failed':
      return `payment-failed:${event.accountId}:${day(now)}:${to}`;
    case 'usage.near_limit':
      return `usage-near-limit:${event.accountId}:${event.level}:${month(now)}:${to}`;
  }
}

/** The ledger over `ops_api.mail_claim(p_key, p_kind)` and `ops_api.mail_release(p_key)` (service role). */
export function rpcMailLedger(client: RpcClient): MailLedger {
  async function call(fn: string, args: Record<string, unknown>) {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw Object.assign(new Error(`${fn}: ${error.code ?? 'error'}`), { code: error.code });
    return data;
  }
  return {
    claim: async (key, kind) => (await call('mail_claim', { p_key: key, p_kind: kind })) === true,
    release: async (key) => void (await call('mail_release', { p_key: key })),
  };
}

/** In memory: tests and local runs. */
export function memoryMailLedger(): MailLedger & { keys: Set<string> } {
  const keys = new Set<string>();
  return {
    keys,
    async claim(key) {
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    },
    async release(key) {
      keys.delete(key);
    },
  };
}
