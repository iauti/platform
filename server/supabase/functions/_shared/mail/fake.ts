// Generated from packages/mail/src/fake.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** A transport that keeps what it would have sent: tests and local runs without Brevo. */
import { createMailer, MailError, type Mailer, type MailTransport, type OutgoingMail } from './mailer.ts';

export interface MemoryTransport extends MailTransport {
  sent: OutgoingMail[];
  /** Make the next deliveries fail (simulates an outage). */
  failWith(error: MailError | null): void;
}

export function memoryTransport(): MemoryTransport {
  const sent: OutgoingMail[] = [];
  let failure: MailError | null = null;
  return {
    sent,
    failWith(error) {
      failure = error;
    },
    async deliver(mail) {
      if (failure) throw failure;
      sent.push(mail);
      return { messageId: `memory-${sent.length}` };
    },
  };
}

/** A Mailer with real templates over a memory transport. */
export function memoryMailer(): { mailer: Mailer; transport: MemoryTransport; sent: OutgoingMail[] } {
  const transport = memoryTransport();
  return { mailer: createMailer({ transport }), transport, sent: transport.sent };
}

