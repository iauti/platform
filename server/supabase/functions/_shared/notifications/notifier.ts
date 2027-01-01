// Generated from packages/notifications/src/notifier.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The notifier: look up the audience, decide, deliver. It never throws and never blocks the
 * caller's work: API routes call `dispatch` after their write succeeded and answer at once.
 * Logs carry the event type, channel and counts only: no addresses, no content, no keys.
 * With a ledger, each delivery claims its key first (ledger.ts): a mail already sent (or being
 * sent by a racing trigger) is skipped, a failed send is released for the next try. If the ledger
 * itself fails the mail is sent anyway: a duplicate is better than a missed billing mail.
 */
import type { Mailer } from '../mail/index.ts';
import { decide, type ChannelId, type Delivery } from './decide.ts';
import type { Directory } from './directory.ts';
import type { DomainEvent } from './events.ts';
import { deliveryKey, type MailLedger } from './ledger.ts';

export interface Channel {
  id: ChannelId;
  deliver(delivery: Delivery): Promise<void>;
}

/** Email through the Mailer port, in the recipient's language. */
export function emailChannel(mailer: Mailer): Channel {
  return {
    id: 'email',
    async deliver(d) {
      await mailer.send({ to: { email: d.recipient.email }, template: d.message.template, params: d.message.params as never, locale: d.recipient.locale ?? 'en', tags: [d.topic] });
    },
  };
}

export interface NotifyLog {
  info(event: string, fields: Record<string, string | number>): void;
  error(event: string, fields: Record<string, string | number>): void;
}

export interface NotifyResult {
  type: DomainEvent['type'];
  delivered: number;
  failed: number;
  skipped: number;
}

export interface Notifier {
  notify(event: DomainEvent): Promise<NotifyResult>;
}

/** console with fields only; the edge functions use it. */
export const consoleLog: NotifyLog = {
  info: (e, f) => console.log(e, JSON.stringify(f)),
  error: (e, f) => console.error(e, JSON.stringify(f)),
};

export function createNotifier({
  directory,
  channels,
  dashboardUrl,
  log = consoleLog,
  ledger,
  now = () => new Date(),
}: {
  directory: Directory;
  channels: Channel[];
  dashboardUrl: string;
  log?: NotifyLog;
  ledger?: MailLedger;
  now?: () => Date;
}): Notifier {
  const byId = new Map(channels.map((c) => [c.id, c]));
  return {
    async notify(event) {
      const result: NotifyResult = { type: event.type, delivered: 0, failed: 0, skipped: 0 };
      let deliveries: Delivery[];
      try {
        const audience =
          'projectId' in event ? { project: await directory.project(event.projectId) } : { account: await directory.account(event.accountId) };
        deliveries = decide(event, audience, { dashboardUrl });
      } catch (err) {
        log.error('notify.lookup', { type: event.type, error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
        result.failed = 1;
        return result;
      }
      await Promise.all(
        deliveries.map(async (d) => {
          const channel = byId.get(d.channel);
          if (!channel) {
            result.skipped++;
            return;
          }
          const key = ledger ? deliveryKey(event, d, now()) : null;
          let claimed = false;
          if (ledger && key) {
            try {
              if (!(await ledger.claim(key, d.message.template))) {
                result.skipped++;
                return;
              }
              claimed = true;
            } catch (err) {
              log.error('notify.ledger', { type: event.type, error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
            }
          }
          try {
            await channel.deliver(d);
            result.delivered++;
          } catch (err) {
            result.failed++;
            log.error('notify.deliver', { type: event.type, channel: d.channel, error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
            if (claimed && key) await ledger!.release(key).catch(() => undefined);
          }
        }),
      );
      log.info('notify', { ...result });
      return result;
    },
  };
}

/**
 * Fire and forget: start the notification and keep it alive past the response with
 * `waitUntil` (EdgeRuntime.waitUntil in Supabase functions). Never throws, never awaited by the route.
 */
export function dispatch(notifier: Notifier, events: DomainEvent | DomainEvent[], waitUntil?: (p: Promise<unknown>) => void): void {
  const list = Array.isArray(events) ? events : [events];
  if (!list.length) return;
  const work = Promise.all(list.map((e) => notifier.notify(e))).catch(() => undefined);
  waitUntil?.(work);
}
