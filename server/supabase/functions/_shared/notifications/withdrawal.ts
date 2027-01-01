// Generated from packages/notifications/src/withdrawal.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The withdrawal mails: the confirmation to the address the customer gave (the acknowledgement
 * on a durable medium, §13a FAGG) and a copy to the seller. Each is claimed in the mail ledger
 * first (`withdrawal:<id>:customer`, `withdrawal:<id>:seller`), so a repeated withdrawal request
 * mails once. Logs carry counts only: no name, address or amount.
 */
import type { Locale, Mailer } from '../mail/index.ts';
import type { Directory } from './directory.ts';
import type { MailLedger } from './ledger.ts';
import type { NotifyLog } from './notifier.ts';
import { consoleLog } from './notifier.ts';

/** A completed withdrawal (structural: billing's WithdrawalRecord). */
export interface WithdrawalMail {
  id: string;
  accountId: string;
  name: string;
  email: string;
  plan: string;
  interval: 'month' | 'year' | null;
  subscriptionStartedAt: string | null;
  receivedAt: string;
  refundAmount: number | null;
  currency: string | null;
  refundId: string | null;
}

export interface WithdrawalMailResult {
  delivered: number;
  failed: number;
  skipped: number;
}

export function withdrawalMailer({
  mailer,
  ledger,
  directory,
  dashboardUrl,
  sellerEmail,
  planName,
  log = consoleLog,
}: {
  mailer: Mailer;
  ledger?: MailLedger;
  /** For the billing link (/p/<slug>/billing). */
  directory?: Directory;
  dashboardUrl: string;
  sellerEmail: string;
  planName: (id: string) => string;
  log?: NotifyLog;
}): (w: WithdrawalMail) => Promise<WithdrawalMailResult> {
  const base = dashboardUrl.endsWith('/') ? dashboardUrl : `${dashboardUrl}/`;
  return async (w) => {
    const result: WithdrawalMailResult = { delivered: 0, failed: 0, skipped: 0 };
    let slug: string | null = null;
    // The confirmation goes out in the account owner's language (the one who withdrew); the
    // seller's copy in English.
    let locale: Locale = 'en';
    try {
      const account = await directory?.account(w.accountId);
      slug = account?.projectSlug ?? null;
      locale = account?.owner?.locale ?? 'en';
    } catch {
      slug = null;
    }
    const billingUrl = new URL(slug ? `p/${encodeURIComponent(slug)}/billing` : '', base).toString();
    const facts = {
      name: w.name,
      planName: planName(w.plan),
      interval: w.interval,
      startedAt: w.subscriptionStartedAt,
      receivedAt: w.receivedAt,
      refundAmount: w.refundAmount ?? 0,
      currency: w.currency,
      billingUrl,
    };
    const sends = [
      { key: `withdrawal:${w.id}:customer`, kind: 'withdrawal-confirmation', send: () => mailer.send({ to: { email: w.email, name: w.name }, template: 'withdrawal-confirmation', params: facts, locale, tags: ['billing'] }) },
      {
        key: `withdrawal:${w.id}:seller`,
        kind: 'withdrawal-received',
        send: () =>
          mailer.send({
            to: { email: sellerEmail },
            replyTo: { email: w.email, name: w.name },
            template: 'withdrawal-received',
            params: { ...facts, email: w.email, accountId: w.accountId, refundId: w.refundId },
            tags: ['billing'],
          }),
      },
    ];
    for (const s of sends) {
      let claimed = false;
      if (ledger) {
        try {
          if (!(await ledger.claim(s.key, s.kind))) {
            result.skipped++;
            continue;
          }
          claimed = true;
        } catch (err) {
          // A duplicate is better than a missing confirmation.
          log.error('notify.ledger', { type: 'billing.withdrawal', error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
        }
      }
      try {
        await s.send();
        result.delivered++;
      } catch (err) {
        result.failed++;
        log.error('notify.deliver', { type: 'billing.withdrawal', channel: 'email', error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
        if (claimed) await ledger!.release(s.key).catch(() => undefined);
      }
    }
    log.info('notify', { type: 'billing.withdrawal', ...result });
    return result;
  };
}
