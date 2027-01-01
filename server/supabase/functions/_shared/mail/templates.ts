// Generated from packages/mail/src/templates.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Typed templates: params in, subject + HTML + text out. Nothing the app's users wrote (report
 * text, replies, emails) goes into a mail: they link to the dashboard, which shows it after sign-in.
 * The one exception is the withdrawal: its confirmation repeats the name and address the person
 * entered themselves, to them and to the seller, because that is the record of the withdrawal.
 * Every template comes in English and German (`locale`, English when left out): the German
 * matches the dashboard's (formal "Sie"; a withdrawal is a "Rücktritt").
 */
import { brand } from './brand.ts';
import { renderHtml, renderText, type Block } from './layout.ts';
import { intlLocale, type Locale } from './locale.ts';

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

type Spec = { subject: string; title: string; block: Block };

const render = (locale: Locale, { subject, title, block }: Spec): Rendered => ({
  subject,
  html: renderHtml(title, block, locale),
  text: renderText(title, block),
});

const prefsFooter = (settingsUrl: string, locale: Locale) =>
  locale === 'de'
    ? { footer: 'Sie erhalten diese E-Mail, weil Sie Mitglied dieser App auf IAUTI Platform sind.', footerLink: { label: 'Benachrichtigungen ändern', url: settingsUrl } }
    : { footer: 'You get this because you are a member of this app on IAUTI Platform.', footerLink: { label: 'Change notifications', url: settingsUrl } };

const seller = brand.seller;
const sellerLine = (locale: Locale) => `${seller.name}, ${seller.address}, ${seller.country[locale]}, ${seller.email}`;
const STRIPE_FOOTER = {
  en: 'Receipts and invoices come from Stripe, our payment provider.',
  de: 'Belege und Rechnungen kommen von Stripe, unserem Zahlungsanbieter.',
} as const;

/** €19.00 (English) or 19,00 € (German) from 1900 cents. */
export function formatMoney(minor: number, currency: string | null | undefined, locale: Locale = 'en'): string {
  const code = (currency || 'eur').toUpperCase();
  try {
    return new Intl.NumberFormat(locale === 'de' ? 'de' : 'en-IE', { style: 'currency', currency: code }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${code}`;
  }
}

/** 20 December 2026, or 20. Dezember 2026 (in Vienna, where the seller is). */
export function formatDate(iso: string | null | undefined, locale: Locale = 'en'): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return locale === 'de' ? 'unbekanntes Datum' : 'unknown date';
  return d.toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Vienna' });
}

/** 23 December 2026, 10:00 CET, or 23. Dezember 2026, 10:00 MEZ. */
export function formatDateTime(iso: string | null | undefined, locale: Locale = 'en'): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return locale === 'de' ? 'unbekannte Zeit' : 'unknown time';
  const time = d.toLocaleTimeString(intlLocale(locale), { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vienna', timeZoneName: 'short' });
  return `${formatDate(iso, locale)}, ${time}`;
}

const INTERVAL = { en: { month: 'monthly', year: 'yearly' }, de: { month: 'monatlich', year: 'jährlich' } } as const;
const contractName = (planName: string, interval: 'month' | 'year' | null, locale: Locale) =>
  [`IAUTI Platform ${planName}`, interval ? INTERVAL[locale][interval] : null].filter(Boolean).join(', ');

const KIND_LABEL: Record<Locale, Record<string, string>> = {
  en: { bug: 'bug report', idea: 'idea', question: 'question', praise: 'note of praise' },
  de: { bug: 'Fehlermeldung', idea: 'Idee', question: 'Frage', praise: 'Lob' },
};
const kindLabel = (kind: string, locale: Locale) => KIND_LABEL[locale][kind] ?? (locale === 'de' ? 'Meldung' : 'report');
/** German: "Neue Idee", but "Neues Lob" (neuter). */
const newKind = (kind: string) => `${kind === 'praise' ? 'Neues' : 'Neue'} ${kindLabel(kind, 'de')}`;
const aKind = (kind: string) => `${kind === 'praise' ? 'ein' : 'eine'} ${kindLabel(kind, 'de')}`;
const num = (n: number, locale: Locale) => n.toLocaleString(locale === 'de' ? 'de' : 'en-US');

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


const withdrawalFacts = (p: WithdrawalParams, locale: Locale) =>
  locale === 'de'
    ? [
        `Vertrag: ${contractName(p.planName, p.interval, 'de')}, Beginn ${formatDate(p.startedAt, 'de')}.`,
        `Rücktritt erhalten: ${formatDateTime(p.receivedAt, 'de')}.`,
        p.refundAmount > 0
          ? `Erstattung: ${formatMoney(p.refundAmount, p.currency, 'de')}, binnen 14 Tagen auf das verwendete Zahlungsmittel. Das ist der bezahlte Betrag abzüglich des Anteils für die Tage, an denen ${p.planName} aktiv war, bevor Sie uns informiert haben.`
          : 'Erstattung: Für dieses Abo wurde nichts bezahlt, daher gibt es nichts zu erstatten.',
      ]
    : [
        `Contract: ${contractName(p.planName, p.interval, 'en')}, started ${formatDate(p.startedAt)}.`,
        `Withdrawal received: ${formatDateTime(p.receivedAt)}.`,
        p.refundAmount > 0
          ? `Refund: ${formatMoney(p.refundAmount, p.currency)}, to the payment method you used, within 14 days. That is what you paid minus the share for the days ${p.planName} was on before you told us.`
          : 'Refund: nothing was paid for this subscription, so there is nothing to refund.',
      ];

/** Each template in each language: params → subject, title and body. */
const specs = {
  'feedback-received': {
    en: (p: FeedbackReceivedParams): Spec => ({
      subject: `New ${kindLabel(p.kind, 'en')} for ${p.projectName}`,
      title: `New ${kindLabel(p.kind, 'en')} for ${p.projectName}`,
      block: {
        paragraphs: [`Someone sent a ${kindLabel(p.kind, 'en')} from ${p.projectName}. Read it and reply in the dashboard; your reply reaches them in the app.`],
        action: { label: 'Open the report', url: p.reportUrl },
        ...prefsFooter(p.settingsUrl, 'en'),
      },
    }),
    de: (p: FeedbackReceivedParams): Spec => ({
      subject: `${newKind(p.kind)} für ${p.projectName}`,
      title: `${newKind(p.kind)} für ${p.projectName}`,
      block: {
        paragraphs: [`Jemand hat aus ${p.projectName} ${aKind(p.kind)} gesendet. Lesen und beantworten Sie die Meldung im Dashboard; Ihre Antwort erreicht die Person in der App.`],
        action: { label: 'Meldung öffnen', url: p.reportUrl },
        ...prefsFooter(p.settingsUrl, 'de'),
      },
    }),
  },

  'thread-replied': {
    en: (p: ThreadRepliedParams): Spec => ({
      subject: `New reply on a report for ${p.projectName}`,
      title: 'A user replied',
      block: {
        paragraphs: [`Someone replied in a feedback thread for ${p.projectName}.`],
        action: { label: 'Open the thread', url: p.reportUrl },
        ...prefsFooter(p.settingsUrl, 'en'),
      },
    }),
    de: (p: ThreadRepliedParams): Spec => ({
      subject: `Neue Antwort auf eine Meldung für ${p.projectName}`,
      title: 'Ein Nutzer hat geantwortet',
      block: {
        paragraphs: [`Jemand hat auf eine Meldung für ${p.projectName} geantwortet.`],
        action: { label: 'Verlauf öffnen', url: p.reportUrl },
        ...prefsFooter(p.settingsUrl, 'de'),
      },
    }),
  },

  'plan-changed': {
    en: (p: PlanChangedParams): Spec => ({
      subject: `Your IAUTI Platform plan is now ${p.toPlan}`,
      title: `You are on ${p.toPlan}`,
      block: {
        paragraphs:
          p.toPlan === 'Free'
            ? [`Your plan changed from ${p.fromPlan} to ${p.toPlan}. Your apps keep running; Free limits apply from now on.`]
            : [`Your plan changed from ${p.fromPlan} to ${p.toPlan}. Thank you! Everything in ${p.toPlan} is on now.`],
        action: { label: 'See billing', url: p.billingUrl },
        footer: STRIPE_FOOTER.en,
      },
    }),
    de: (p: PlanChangedParams): Spec => ({
      subject: `Ihr Tarif bei IAUTI Platform ist jetzt ${p.toPlan}`,
      title: `Sie nutzen jetzt ${p.toPlan}`,
      block: {
        paragraphs:
          p.toPlan === 'Free'
            ? [`Ihr Tarif wurde von ${p.fromPlan} auf ${p.toPlan} geändert. Ihre Apps laufen weiter; ab jetzt gelten die Limits von Free.`]
            : [`Ihr Tarif wurde von ${p.fromPlan} auf ${p.toPlan} geändert. Danke! Alles aus ${p.toPlan} ist jetzt aktiv.`],
        action: { label: 'Zur Abrechnung', url: p.billingUrl },
        footer: STRIPE_FOOTER.de,
      },
    }),
  },

  'payment-failed': {
    en: (p: PaymentFailedParams): Spec => ({
      subject: 'Your IAUTI Platform payment did not go through',
      title: 'A payment did not go through',
      block: {
        paragraphs: ['We could not charge the card on file for your IAUTI Platform subscription. Stripe will retry over the next days; your plan stays on meanwhile.'],
        note: 'If the payment keeps failing, the subscription ends and your account moves to Free.',
        action: { label: 'Update the payment method', url: p.billingUrl },
      },
    }),
    de: (p: PaymentFailedParams): Spec => ({
      subject: 'Ihre Zahlung für IAUTI Platform ist nicht durchgegangen',
      title: 'Eine Zahlung ist nicht durchgegangen',
      block: {
        paragraphs: ['Wir konnten die hinterlegte Karte für Ihr Abo bei IAUTI Platform nicht belasten. Stripe versucht es in den nächsten Tagen erneut; Ihr Tarif bleibt so lange aktiv.'],
        note: 'Schlägt die Zahlung weiter fehl, endet das Abo und Ihr Konto wechselt zu Free.',
        action: { label: 'Zahlungsmittel aktualisieren', url: p.billingUrl },
      },
    }),
  },

  'usage-near-limit': {
    en: (p: UsageNearLimitParams): Spec => ({
      subject: p.level === 'over' ? `Your apps reached the ${p.planName} install limit` : `Your apps are close to the ${p.planName} install limit`,
      title: p.level === 'over' ? 'At the install limit' : 'Close to the install limit',
      block: {
        paragraphs: [
          `Your apps had ${num(p.used, 'en')} monthly active installs; ${p.planName} includes ${num(p.limit, 'en')}.`,
          !p.pauses
            ? 'Nothing stops: check-ins and feedback keep arriving.'
            : p.level === 'over'
              ? 'Update checks and feedback keep working. If your apps stay over the limit for 7 days, or go above 120% of it, screenshots with feedback and IAUTI Cloud push pause until you are back under the limit or on a larger plan.'
              : 'Nothing changes yet. Over the limit, update checks and feedback keep working; after 7 days over it, or above 120% of it, screenshots with feedback and IAUTI Cloud push pause.',
        ],
        action: { label: 'See usage and plans', url: p.billingUrl },
      },
    }),
    de: (p: UsageNearLimitParams): Spec => ({
      subject: p.level === 'over' ? `Ihre Apps haben das Installationslimit von ${p.planName} erreicht` : `Ihre Apps sind nah am Installationslimit von ${p.planName}`,
      title: p.level === 'over' ? 'Am Installationslimit' : 'Nah am Installationslimit',
      block: {
        paragraphs: [
          `Ihre Apps hatten ${num(p.used, 'de')} monatlich aktive Installationen; ${p.planName} enthält ${num(p.limit, 'de')}.`,
          !p.pauses
            ? 'Nichts stoppt: Check-ins und Feedback kommen weiter an.'
            : p.level === 'over'
              ? 'Update-Prüfungen und Feedback funktionieren weiter. Bleiben Ihre Apps 7 Tage über dem Limit oder liegen sie über 120 % davon, pausieren Screenshots im Feedback und IAUTI-Cloud-Push, bis Sie wieder unter dem Limit oder in einem größeren Tarif sind.'
              : 'Noch ändert sich nichts. Über dem Limit funktionieren Update-Prüfungen und Feedback weiter; nach 7 Tagen darüber oder ab 120 % pausieren Screenshots im Feedback und IAUTI-Cloud-Push.',
        ],
        action: { label: 'Nutzung und Tarife ansehen', url: p.billingUrl },
      },
    }),
  },

  'pro-welcome': {
    en: (p: ProWelcomeParams): Spec => {
      const price = p.amount !== null ? `${formatMoney(p.amount, p.currency)} a ${p.interval === 'year' ? 'year' : 'month'}, VAT included` : null;
      return {
        subject: `Welcome to IAUTI Platform ${p.planName}`,
        title: `Welcome to ${p.planName}`,
        block: {
          paragraphs: [
            'Thank you for subscribing. This mail confirms your contract; keep it for your records.',
            `Plan: ${contractName(p.planName, p.interval, 'en')}${price ? `, ${price}` : ''}. Started ${formatDate(p.startedAt)}.`,
            `It renews every ${p.interval === 'year' ? 'year' : 'month'} until you cancel. Cancel any time in Manage billing on the billing page; ${p.planName} stays on until the end of the period you paid for.`,
            `Seller: ${sellerLine('en')}.`,
            `Terms: ${p.termsUrl}`,
          ],
          note: `Consumers in the EU may withdraw within 14 days${p.withdrawalDeadline ? `, until ${formatDateTime(p.withdrawalDeadline)}` : ''}, without giving a reason: use "Withdraw from contract here" on the billing page. You get back what you paid minus the days ${p.planName} was on.`,
          action: { label: 'Open billing', url: p.billingUrl },
          footer: STRIPE_FOOTER.en,
        },
      };
    },
    de: (p: ProWelcomeParams): Spec => {
      const price = p.amount !== null ? `${formatMoney(p.amount, p.currency, 'de')} pro ${p.interval === 'year' ? 'Jahr' : 'Monat'}, inkl. USt.` : null;
      return {
        subject: `Willkommen bei IAUTI Platform ${p.planName}`,
        title: `Willkommen bei ${p.planName}`,
        block: {
          paragraphs: [
            'Danke für Ihr Abo. Diese E-Mail bestätigt Ihren Vertrag; bewahren Sie sie bitte auf.',
            `Tarif: ${contractName(p.planName, p.interval, 'de')}${price ? `, ${price}` : '.'} Beginn: ${formatDate(p.startedAt, 'de')}.`,
            `Das Abo verlängert sich jedes ${p.interval === 'year' ? 'Jahr' : 'Monat'}, bis Sie kündigen. Kündigen können Sie jederzeit unter „Abrechnung verwalten“ auf der Seite Abrechnung; ${p.planName} bleibt bis zum Ende des bezahlten Zeitraums aktiv.`,
            `Verkäufer: ${sellerLine('de')}.`,
            `AGB: ${p.termsUrl}`,
          ],
          note: `Verbraucher in der EU können binnen 14 Tagen${p.withdrawalDeadline ? `, bis ${formatDateTime(p.withdrawalDeadline, 'de')},` : ''} ohne Angabe von Gründen vom Vertrag zurücktreten: mit „Hier vom Vertrag zurücktreten“ auf der Seite Abrechnung. Sie erhalten den bezahlten Betrag zurück, abzüglich der Tage, an denen ${p.planName} aktiv war.`,
          action: { label: 'Abrechnung öffnen', url: p.billingUrl },
          footer: STRIPE_FOOTER.de,
        },
      };
    },
  },

  'withdrawal-confirmation': {
    en: (p: WithdrawalParams): Spec => ({
      subject: 'We received your withdrawal',
      title: 'Withdrawal received',
      block: {
        paragraphs: [
          `Hello ${p.name}, this confirms that you withdrew from your IAUTI Platform contract. Keep this mail for your records.`,
          ...withdrawalFacts(p, 'en'),
          'The subscription has ended and your account moved to Free. Your apps keep running; Free limits apply from now on.',
          `Seller: ${sellerLine('en')}.`,
        ],
        action: { label: 'See billing', url: p.billingUrl },
        footer: `Questions about the refund: ${seller.email}.`,
      },
    }),
    de: (p: WithdrawalParams): Spec => ({
      subject: 'Wir haben Ihren Rücktritt erhalten',
      title: 'Rücktritt erhalten',
      block: {
        paragraphs: [
          `Guten Tag ${p.name}, hiermit bestätigen wir, dass Sie von Ihrem Vertrag mit IAUTI Platform zurückgetreten sind. Bewahren Sie diese E-Mail bitte auf.`,
          ...withdrawalFacts(p, 'de'),
          'Das Abo ist beendet und Ihr Konto wurde auf Free umgestellt. Ihre Apps laufen weiter; ab jetzt gelten die Limits von Free.',
          `Verkäufer: ${sellerLine('de')}.`,
        ],
        action: { label: 'Zur Abrechnung', url: p.billingUrl },
        footer: `Fragen zur Erstattung: ${seller.email}.`,
      },
    }),
  },

  'withdrawal-received': {
    en: (p: WithdrawalReceivedParams): Spec => ({
      subject: `Withdrawal received: ${contractName(p.planName, p.interval, 'en')}`,
      title: 'A customer withdrew',
      block: {
        paragraphs: [
          `Copy of the withdrawal confirmation sent to ${p.email}.`,
          `Name: ${p.name}. Account: ${p.accountId}.`,
          ...withdrawalFacts(p, 'en'),
          `Stripe refund: ${p.refundId ?? 'none'}. The subscription was cancelled at once and the account moved to Free.`,
        ],
      },
    }),
    de: (p: WithdrawalReceivedParams): Spec => ({
      subject: `Rücktritt erhalten: ${contractName(p.planName, p.interval, 'de')}`,
      title: 'Ein Kunde ist zurückgetreten',
      block: {
        paragraphs: [
          `Kopie der Rücktrittsbestätigung an ${p.email}.`,
          `Name: ${p.name}. Konto: ${p.accountId}.`,
          ...withdrawalFacts(p, 'de'),
          `Stripe-Erstattung: ${p.refundId ?? 'keine'}. Das Abo wurde sofort gekündigt und das Konto auf Free umgestellt.`,
        ],
      },
    }),
  },

  'team-invite': {
    en: (p: TeamInviteParams): Spec => ({
      subject: `You are invited to ${p.projectName} on IAUTI Platform`,
      title: `Join ${p.projectName}`,
      block: {
        paragraphs: [
          `${p.inviterEmail ?? 'An owner'} invited you to the app ${p.projectName} on IAUTI Platform: versions in use, update rules and feedback from its users.`,
          `Accept with this address: you sign in with a link we mail you, no password. The invite expires in ${p.expiresInDays} day${p.expiresInDays === 1 ? '' : 's'}.`,
        ],
        action: { label: 'Accept the invite', url: p.acceptUrl },
        footer: 'If you did not expect this, ignore this mail: nothing happens without the link. Questions: support@iautilabs.com.',
      },
    }),
    de: (p: TeamInviteParams): Spec => ({
      subject: `Sie sind zu ${p.projectName} auf IAUTI Platform eingeladen`,
      title: `${p.projectName} beitreten`,
      block: {
        paragraphs: [
          `${p.inviterEmail ?? 'Ein Eigentümer'} hat Sie zur App ${p.projectName} auf IAUTI Platform eingeladen: Versionen im Einsatz, Update-Regeln und Feedback ihrer Nutzer.`,
          `Nehmen Sie mit dieser Adresse an: Sie melden sich mit einem Link an, den wir Ihnen senden, ohne Passwort. Die Einladung läuft in ${p.expiresInDays} ${p.expiresInDays === 1 ? 'Tag' : 'Tagen'} ab.`,
        ],
        action: { label: 'Einladung annehmen', url: p.acceptUrl },
        footer: 'Wenn Sie das nicht erwartet haben, ignorieren Sie diese E-Mail: Ohne den Link passiert nichts. Fragen: support@iautilabs.com.',
      },
    }),
  },
} satisfies Record<string, Record<Locale, (params: never) => Spec>>;

type Specs = typeof specs;
const template =
  <T extends keyof Specs>(id: T) =>
  (params: Parameters<Specs[T]['en']>[0], locale: Locale = 'en'): Rendered =>
    render(locale, (specs[id][locale === 'de' ? 'de' : 'en'] as (p: typeof params) => Spec)(params));

/** Every template: `(params, locale = 'en') → { subject, html, text }`. */
export const templates: { [T in keyof Specs]: (params: Parameters<Specs[T]['en']>[0], locale?: Locale) => Rendered } = {
  'feedback-received': template('feedback-received'),
  'thread-replied': template('thread-replied'),
  'plan-changed': template('plan-changed'),
  'payment-failed': template('payment-failed'),
  'usage-near-limit': template('usage-near-limit'),
  'pro-welcome': template('pro-welcome'),
  'withdrawal-confirmation': template('withdrawal-confirmation'),
  'withdrawal-received': template('withdrawal-received'),
  'team-invite': template('team-invite'),
};

export type Templates = typeof templates;
export type TemplateId = keyof Templates;
export type TemplateParams<T extends TemplateId> = Parameters<Templates[T]>[0];

export function renderTemplate<T extends TemplateId>(id: T, params: TemplateParams<T>, locale: Locale = 'en'): Rendered {
  return (templates[id] as (p: TemplateParams<T>, l: Locale) => Rendered)(params, locale);
}

export { brand };
