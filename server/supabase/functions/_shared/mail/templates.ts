// Generated from packages/mail/src/templates.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Typed templates: params in, subject + HTML + text out. Nothing the app's users wrote (report
 * text, replies, emails) goes into a mail: they link to the dashboard, which shows it after sign-in.
 * The one exception is the withdrawal: its confirmation repeats the name and address the person
 * entered themselves, to them and to the seller, because that is the record of the withdrawal.
 */
import { brand } from './brand.ts';
import { renderHtml, renderText, type Block } from './layout.ts';

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

const render = (subject: string, title: string, block: Block): Rendered => ({
  subject,
  html: renderHtml(title, block),
  text: renderText(title, block),
});

const prefsFooter = (settingsUrl: string) => ({
  footer: 'You get this because you are a member of this app on IAUTI Platform.',
  footerLink: { label: 'Change notifications', url: settingsUrl },
});

const seller = brand.seller;
const sellerLine = `${seller.name}, ${seller.address}, ${seller.email}`;

/** €19.00 from 1900 cents. */
export function formatMoney(minor: number, currency: string | null | undefined): string {
  const code = (currency || 'eur').toUpperCase();
  try {
    return new Intl.NumberFormat('en-IE', { style: 'currency', currency: code }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${code}`;
  }
}

/** 20 December 2026 (in Vienna, where the seller is). */
export function formatDate(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return 'unknown date';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Vienna' });
}

/** 23 December 2026, 10:00 CET. */
export function formatDateTime(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return 'unknown time';
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vienna', timeZoneName: 'short' });
  return `${formatDate(iso)}, ${time}`;
}

const intervalWord = (i: 'month' | 'year' | null) => (i === 'year' ? 'yearly' : i === 'month' ? 'monthly' : null);
const contractName = (planName: string, interval: 'month' | 'year' | null) => [`IAUTI Platform ${planName}`, intervalWord(interval)].filter(Boolean).join(', ');

const KIND_LABEL: Record<string, string> = { bug: 'bug report', idea: 'idea', question: 'question', praise: 'note of praise' };
const kindLabel = (kind: string) => KIND_LABEL[kind] ?? 'report';
const num = (n: number) => n.toLocaleString('en-US');

export interface FeedbackReceivedParams {
  projectName: string;
  kind: string;
  reportUrl: string;
  settingsUrl: string;
}

export interface ThreadRepliedParams {
  projectName: string;
  reportUrl: string;
  settingsUrl: string;
}

export interface PlanChangedParams {
  fromPlan: string;
  toPlan: string;
  billingUrl: string;
}

export interface PaymentFailedParams {
  billingUrl: string;
}

export interface UsageNearLimitParams {
  used: number;
  limit: number;
  level: 'near' | 'over';
  planName: string;
  /** The plan has screenshots or IAUTI Cloud push, which pause past the grace. */
  pauses?: boolean;
  billingUrl: string;
}

export interface TeamInviteParams {
  projectName: string;
  /** Who invited, when known. */
  inviterEmail: string | null;
  acceptUrl: string;
  /** Days until the link expires. */
  expiresInDays: number;
}

export interface ProWelcomeParams {
  planName: string;
  interval: 'month' | 'year' | null;
  /** Minor units, VAT included; null when unknown. */
  amount: number | null;
  currency: string | null;
  /** ISO time the subscription started. */
  startedAt: string | null;
  /** The last day to withdraw (ISO). */
  withdrawalDeadline: string | null;
  termsUrl: string;
  billingUrl: string;
}

export interface WithdrawalParams {
  name: string;
  planName: string;
  interval: 'month' | 'year' | null;
  /** ISO. */
  startedAt: string | null;
  /** ISO time the withdrawal was received. */
  receivedAt: string;
  /** Minor units. */
  refundAmount: number;
  currency: string | null;
  billingUrl: string;
}

export interface WithdrawalReceivedParams extends WithdrawalParams {
  /** The confirmation address the customer gave. */
  email: string;
  accountId: string;
  /** Stripe's refund id, null when nothing was refunded. */
  refundId: string | null;
}

const withdrawalFacts = (p: WithdrawalParams) => [
  `Contract: ${contractName(p.planName, p.interval)}, started ${formatDate(p.startedAt)}.`,
  `Withdrawal received: ${formatDateTime(p.receivedAt)}.`,
  p.refundAmount > 0
    ? `Refund: ${formatMoney(p.refundAmount, p.currency)}, to the payment method you used, within 14 days. That is what you paid minus the share for the days ${p.planName} was on before you told us.`
    : 'Refund: nothing was paid for this subscription, so there is nothing to refund.',
];

export const templates = {
  'feedback-received': (p: FeedbackReceivedParams) =>
    render(`New ${kindLabel(p.kind)} for ${p.projectName}`, `New ${kindLabel(p.kind)} for ${p.projectName}`, {
      paragraphs: [`Someone sent a ${kindLabel(p.kind)} from ${p.projectName}. Read it and reply in the dashboard; your reply reaches them in the app.`],
      action: { label: 'Open the report', url: p.reportUrl },
      ...prefsFooter(p.settingsUrl),
    }),

  'thread-replied': (p: ThreadRepliedParams) =>
    render(`New reply on a report for ${p.projectName}`, `A user replied`, {
      paragraphs: [`Someone replied in a feedback thread for ${p.projectName}.`],
      action: { label: 'Open the thread', url: p.reportUrl },
      ...prefsFooter(p.settingsUrl),
    }),

  'plan-changed': (p: PlanChangedParams) =>
    render(`Your IAUTI Platform plan is now ${p.toPlan}`, `You are on ${p.toPlan}`, {
      paragraphs:
        p.toPlan === 'Free'
          ? [`Your plan changed from ${p.fromPlan} to ${p.toPlan}. Your apps keep running; Free limits apply from now on.`]
          : [`Your plan changed from ${p.fromPlan} to ${p.toPlan}. Thank you! Everything in ${p.toPlan} is on now.`],
      action: { label: 'See billing', url: p.billingUrl },
      footer: 'Receipts and invoices come from Stripe, our payment provider.',
    }),

  'payment-failed': (p: PaymentFailedParams) =>
    render('Your IAUTI Platform payment did not go through', 'A payment did not go through', {
      paragraphs: ['We could not charge the card on file for your IAUTI Platform subscription. Stripe will retry over the next days; your plan stays on meanwhile.'],
      note: 'If the payment keeps failing, the subscription ends and your account moves to Free.',
      action: { label: 'Update the payment method', url: p.billingUrl },
    }),

  'usage-near-limit': (p: UsageNearLimitParams) =>
    render(
      p.level === 'over' ? `Your apps reached the ${p.planName} install limit` : `Your apps are close to the ${p.planName} install limit`,
      p.level === 'over' ? 'At the install limit' : 'Close to the install limit',
      {
        paragraphs: [
          `Your apps had ${num(p.used)} monthly active installs; ${p.planName} includes ${num(p.limit)}.`,
          !p.pauses
            ? 'Nothing stops: check-ins and feedback keep arriving.'
            : p.level === 'over'
              ? 'Update checks and feedback keep working. If your apps stay over the limit for 7 days, or go above 120% of it, screenshots with feedback and IAUTI Cloud push pause until you are back under the limit or on a larger plan.'
              : 'Nothing changes yet. Over the limit, update checks and feedback keep working; after 7 days over it, or above 120% of it, screenshots with feedback and IAUTI Cloud push pause.',
        ],
        action: { label: 'See usage and plans', url: p.billingUrl },
      },
    ),

  'pro-welcome': (p: ProWelcomeParams) => {
    const price = p.amount !== null ? `${formatMoney(p.amount, p.currency)} a ${p.interval === 'year' ? 'year' : 'month'}, VAT included` : null;
    return render(`Welcome to IAUTI Platform ${p.planName}`, `Welcome to ${p.planName}`, {
      paragraphs: [
        `Thank you for subscribing. This mail confirms your contract; keep it for your records.`,
        `Plan: ${contractName(p.planName, p.interval)}${price ? `, ${price}` : ''}. Started ${formatDate(p.startedAt)}.`,
        `It renews every ${p.interval === 'year' ? 'year' : 'month'} until you cancel. Cancel any time in Manage billing on the billing page; ${p.planName} stays on until the end of the period you paid for.`,
        `Seller: ${sellerLine}.`,
        `Terms: ${p.termsUrl}`,
      ],
      note: `Consumers in the EU may withdraw within 14 days${p.withdrawalDeadline ? `, until ${formatDateTime(p.withdrawalDeadline)}` : ''}, without giving a reason: use "Withdraw from contract here" on the billing page. You get back what you paid minus the days ${p.planName} was on.`,
      action: { label: 'Open billing', url: p.billingUrl },
      footer: 'Receipts and invoices come from Stripe, our payment provider.',
    });
  },

  'withdrawal-confirmation': (p: WithdrawalParams) =>
    render('We received your withdrawal', 'Withdrawal received', {
      paragraphs: [
        `Hello ${p.name}, this confirms that you withdrew from your IAUTI Platform contract. Keep this mail for your records.`,
        ...withdrawalFacts(p),
        'The subscription has ended and your account moved to Free. Your apps keep running; Free limits apply from now on.',
        `Seller: ${sellerLine}.`,
      ],
      action: { label: 'See billing', url: p.billingUrl },
      footer: `Questions about the refund: ${seller.email}.`,
    }),

  'withdrawal-received': (p: WithdrawalReceivedParams) =>
    render(`Withdrawal received: ${contractName(p.planName, p.interval)}`, 'A customer withdrew', {
      paragraphs: [
        `Copy of the withdrawal confirmation sent to ${p.email}.`,
        `Name: ${p.name}. Account: ${p.accountId}.`,
        ...withdrawalFacts(p),
        `Stripe refund: ${p.refundId ?? 'none'}. The subscription was cancelled at once and the account moved to Free.`,
      ],
    }),

  'team-invite': (p: TeamInviteParams) =>
    render(`You are invited to ${p.projectName} on IAUTI Platform`, `Join ${p.projectName}`, {
      paragraphs: [
        `${p.inviterEmail ?? 'An owner'} invited you to the app ${p.projectName} on IAUTI Platform: versions in use, update rules and feedback from its users.`,
        `Accept with this address: you sign in with a link we mail you, no password. The invite expires in ${p.expiresInDays} day${p.expiresInDays === 1 ? '' : 's'}.`,
      ],
      action: { label: 'Accept the invite', url: p.acceptUrl },
      footer: 'If you did not expect this, ignore this mail: nothing happens without the link. Questions: support@iautilabs.com.',
    }),
} satisfies Record<string, (params: never) => Rendered>;

export type Templates = typeof templates;
export type TemplateId = keyof Templates;
export type TemplateParams<T extends TemplateId> = Parameters<Templates[T]>[0];

export function renderTemplate<T extends TemplateId>(id: T, params: TemplateParams<T>): Rendered {
  return (templates[id] as (p: TemplateParams<T>) => Rendered)(params);
}

export { brand };
