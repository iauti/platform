// Generated from packages/notifications/src/decide.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Event + audience → deliveries: who gets what on which channel. Pure. Email is the only
 * channel today; `channelsFor` is the seam where push, webhooks or Slack join (a channel id,
 * a preference, an adapter implementing Channel).
 */
import type { MailMessage, TemplateId } from '../mail/index.ts';
import type { AccountAudience, ProjectAudience, Recipient } from './directory.ts';
import { TOPIC_OF, type DomainEvent, type Topic } from './events.ts';

export type ChannelId = 'email';

/** The EU withdrawal period (mirrors WITHDRAWAL_DAYS in @iauti/platform-billing). */
const WITHDRAWAL_DAYS = 14;

export interface Delivery {
  channel: ChannelId;
  recipient: Recipient;
  /** Rendered by the channel: for email, a Mailer template and its params. */
  message: { template: TemplateId; params: MailMessage['params'] };
  topic: Topic;
}

export interface Audience {
  project?: ProjectAudience | null;
  account?: AccountAudience | null;
}

/** Channels a recipient gets a topic on. Feedback, replies and usage follow preferences; billing always goes. */
export function channelsFor(topic: Topic, recipient: Recipient): ChannelId[] {
  if (topic === 'billing') return ['email'];
  return recipient.preferences[topic] ? ['email'] : [];
}

const link = (base: string, path: string) => new URL(path, base.endsWith('/') ? base : `${base}/`).toString();

export function decide(event: DomainEvent, audience: Audience, { dashboardUrl }: { dashboardUrl: string }): Delivery[] {
  const topic = TOPIC_OF[event.type];
  const fan = (recipients: Recipient[], message: Delivery['message']) =>
    recipients.flatMap((recipient) => channelsFor(topic, recipient).map((channel) => ({ channel, recipient, message, topic })));

  switch (event.type) {
    case 'feedback.received':
    case 'thread.replied': {
      const p = audience.project;
      if (!p) return [];
      const reportUrl = link(dashboardUrl, `p/${encodeURIComponent(p.slug)}/feedback/${encodeURIComponent(event.reportId)}`);
      const settingsUrl = link(dashboardUrl, `p/${encodeURIComponent(p.slug)}/settings#notifications`);
      return event.type === 'feedback.received'
        ? fan(p.members, { template: 'feedback-received', params: { projectName: p.name, kind: event.kind, reportUrl, settingsUrl } })
        : fan(p.members, { template: 'thread-replied', params: { projectName: p.name, reportUrl, settingsUrl } });
    }
    case 'billing.plan_changed':
    case 'billing.pro_started':
    case 'billing.payment_failed':
    case 'usage.near_limit': {
      const a = audience.account;
      if (!a?.owner) return [];
      const billingUrl = link(dashboardUrl, a.projectSlug ? `p/${encodeURIComponent(a.projectSlug)}/billing` : '');
      if (event.type === 'billing.pro_started') {
        const start = event.startedAt ? Date.parse(event.startedAt) : NaN;
        return fan([a.owner], {
          template: 'pro-welcome',
          params: {
            planName: event.planName,
            interval: event.interval,
            amount: event.amount,
            currency: event.currency,
            startedAt: event.startedAt,
            withdrawalDeadline: Number.isFinite(start) ? new Date(start + WITHDRAWAL_DAYS * 86_400_000).toISOString() : null,
            termsUrl: link(dashboardUrl, 'terms'),
            billingUrl,
          },
        });
      }
      if (event.type === 'billing.plan_changed') return fan([a.owner], { template: 'plan-changed', params: { fromPlan: event.fromPlan, toPlan: event.toPlan, billingUrl } });
      if (event.type === 'billing.payment_failed') return fan([a.owner], { template: 'payment-failed', params: { billingUrl } });
      return fan([a.owner], { template: 'usage-near-limit', params: { used: event.used, limit: event.limit, level: event.level, planName: event.planName, pauses: event.pauses ?? false, billingUrl } });
    }
  }
}
