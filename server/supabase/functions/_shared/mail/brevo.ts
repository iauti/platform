// Generated from packages/mail/src/brevo.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Brevo transactional email over fetch: POST https://api.brevo.com/v3/smtp/email with the
 * `api-key` header (BREVO_API_KEY). https://developers.brevo.com/reference/sendtransacemail
 * Errors carry Brevo's code and the HTTP status only, never the message or addresses.
 */
import { MailError, type MailTransport, type OutgoingMail } from './mailer.ts';

export interface BrevoConfig {
  apiKey: string;
  fetch?: typeof fetch;
  endpoint?: string;
}

export function brevoPayload(mail: OutgoingMail) {
  return {
    sender: mail.from,
    to: mail.to,
    replyTo: mail.replyTo,
    subject: mail.subject,
    htmlContent: mail.html,
    textContent: mail.text,
    tags: mail.tags,
  };
}

export function brevoTransport(config: BrevoConfig): MailTransport {
  const doFetch = config.fetch ?? fetch;
  const endpoint = config.endpoint ?? 'https://api.brevo.com/v3/smtp/email';
  return {
    async deliver(mail) {
      if (!config.apiKey) throw new MailError(500, 'not_configured');
      let res: Response;
      try {
        res = await doFetch(endpoint, {
          method: 'POST',
          headers: { 'api-key': config.apiKey, 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(brevoPayload(mail)),
        });
      } catch {
        throw new MailError(0, 'network');
      }
      const body = (await res.json().catch(() => ({}))) as { messageId?: string; code?: string };
      if (!res.ok) throw new MailError(res.status, body.code ?? 'brevo_error');
      return { messageId: body.messageId ?? null };
    },
  };
}
