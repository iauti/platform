// Generated from packages/mail/src/templates.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Typed templates: params in, subject + HTML + text out. Nothing the app's users wrote (report
 * text, replies, emails) goes into a mail: they link to the dashboard, which shows it after sign-in.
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
      paragraphs: ['We could not charge the card on file for your Pro subscription. Stripe will retry over the next days; Pro stays on meanwhile.'],
      note: 'If the payment keeps failing, the subscription ends and your account moves to Free.',
      action: { label: 'Update the payment method', url: p.billingUrl },
    }),

  'usage-near-limit': (p: UsageNearLimitParams) =>
    render(
      p.level === 'over' ? `Your apps passed the ${p.planName} install limit` : `Your apps are close to the ${p.planName} install limit`,
      p.level === 'over' ? 'Over the install limit' : 'Close to the install limit',
      {
        paragraphs: [
          `Your apps had ${num(p.used)} monthly active installs; ${p.planName} includes ${num(p.limit)}.`,
          'Nothing stops: check-ins and feedback keep arriving.',
        ],
        action: { label: 'See usage and plans', url: p.billingUrl },
      },
    ),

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
