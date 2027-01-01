/** The Mailer port and its composition: template → rendered message → transport. */
import { brand } from './brand';
import type { Locale } from './locale';
import { renderTemplate, type TemplateId, type TemplateParams } from './templates';

export interface Address {
  email: string;
  name?: string;
}

export interface MailMessage<T extends TemplateId = TemplateId> {
  to: Address | Address[];
  template: T;
  params: TemplateParams<T>;
  /** The recipient's language; English when left out. */
  locale?: Locale;
  replyTo?: Address;
  /** Provider tags for filtering (template id is always added). Never personal data. */
  tags?: string[];
}

export interface Mailer {
  send<T extends TemplateId>(message: MailMessage<T>): Promise<{ messageId: string | null }>;
}

/** A fully rendered message, what a transport delivers. */
export interface OutgoingMail {
  from: Address;
  to: Address[];
  replyTo: Address;
  subject: string;
  html: string;
  text: string;
  tags: string[];
}

export interface MailTransport {
  deliver(mail: OutgoingMail): Promise<{ messageId: string | null }>;
}

export class MailError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`mail delivery failed: ${code} (${status})`);
    this.name = 'MailError';
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createMailer({ transport, from = brand.from, replyTo = brand.replyTo }: { transport: MailTransport; from?: Address; replyTo?: Address }): Mailer {
  return {
    async send(message) {
      const to = (Array.isArray(message.to) ? message.to : [message.to]).filter((a) => EMAIL.test(a.email));
      if (!to.length) throw new MailError(400, 'no_recipient');
      const rendered = renderTemplate(message.template, message.params, message.locale ?? 'en');
      return transport.deliver({
        from,
        to,
        replyTo: message.replyTo ?? replyTo,
        ...rendered,
        tags: [message.template, ...(message.tags ?? [])],
      });
    },
  };
}
