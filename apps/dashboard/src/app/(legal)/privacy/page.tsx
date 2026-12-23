import type { Metadata } from 'next';
import Link from 'next/link';
import { Todo } from '@/components/legal-todo';
import { COMPANY, LEGAL_UPDATED } from '@/lib/legal';

export const metadata: Metadata = { title: 'Privacy', robots: { index: true } };

export default function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p>Last updated {LEGAL_UPDATED}.</p>
      <p>
        This explains what personal data IAUTI Platform processes, why, where, and for how long. The controller is {COMPANY.name},{' '}
        {COMPANY.address} (<Link href="/imprint">imprint</Link>). For anything about your data, write to{' '}
        <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
      </p>

      <h2>1. If you use the dashboard</h2>
      <ul>
        <li>
          <b>Your email address</b>, to sign you in (we email a link, there is no password), to send the notifications you choose and billing
          mail. Basis: the contract with you (Art. 6(1)(b) GDPR).
        </li>
        <li>
          <b>Your projects, members and invites</b>: who belongs to which app, invites with the invited address (invite links expire after 7 days).
          Basis: the contract.
        </li>
        <li>
          <b>Billing</b>: your plan and subscription status. Card and payment details go to Stripe directly; we never see or store them. Basis:
          the contract, and our legal duty to keep accounting records (Art. 6(1)(c) GDPR).
        </li>
        <li>
          <b>Cookies</b>: only the sign-in session cookie, which the dashboard needs to work. No tracking or advertising cookies, no analytics in
          the dashboard.
        </li>
      </ul>

      <h2>2. Data about your app&apos;s users</h2>
      <p>
        When an app uses our SDK, it sends us data about its installs and the feedback its users write. For this data our customer (the app&apos;s
        developer) is the controller and we process it on their behalf (Art. 28 GDPR). It is:
      </p>
      <ul>
        <li>
          <b>Installs</b>: a random install id the SDK creates, platform, app version and build, OS version, locale, region, install source, number
          of sessions, which update rule applied, and first and last seen. A user id, traits or a push token only if the app sets them.
        </li>
        <li>
          <b>Feedback</b>: the message, its kind, the device and app context, an email address if the user gives one, replies in the thread, and,
          on Pro, screenshots the user attaches.
        </li>
      </ul>
      <p>If you are a user of such an app, the app&apos;s developer is your contact for this data; we help them answer your request.</p>

      <h2>3. Who processes data for us</h2>
      <ul>
        <li>
          <b>Supabase</b> (database, sign-in, file storage, server functions), in the EU: Frankfurt, Germany.
        </li>
        <li>
          <b>Vercel</b> (hosting of the dashboard), served from Frankfurt, Germany (fra1).
        </li>
        <li>
          <b>Stripe</b> (payments, invoices, the customer portal). Stripe is a controller for some payment data under its own privacy policy.
        </li>
        <li>
          <b>Brevo</b> (sending email: sign-in links, invites, notifications), in the EU.
        </li>
      </ul>
      <p>
        Some of these companies are part of groups outside the EU (in the USA). Where data may leave the EU, the transfer rests on the EU-US Data
        Privacy Framework or the EU standard contractual clauses. We do not sell data and do not share it with anyone else, unless the law
        requires it.
      </p>

      <h2>4. How long we keep it</h2>
      <ul>
        <li>
          The dashboard shows feedback and install history for 30 days on Free and 365 days on Pro. <Todo>state how long older rows are stored before they are deleted (today they are kept until the project or account is deleted)</Todo>
        </li>
        <li>Your account, projects and their data: as long as you have the account. When you ask us to delete it, we delete it within 30 days.</li>
        <li>Invites: unused links expire after 7 days. A record that a mail was sent (no content): about 13 months, to avoid sending it twice.</li>
        <li>Billing records: as long as accounting and tax law requires.</li>
      </ul>

      <h2>5. Your rights</h2>
      <p>
        You can ask for access to your data, a copy, correction, deletion, restriction, and object to processing (Art. 15–21 GDPR). To delete your
        account and its data, write to <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> from the address you sign in with. You may also
        complain to a data protection authority: in Moldova the National Center for Personal Data Protection (datepersonale.md), or the
        authority of the EU country where you live or work.
      </p>

      <h2>6. Security</h2>
      <p>
        Data is encrypted in transit, access is limited by row-level rules in the database (members see only their own projects), invite links
        are stored only as hashes, and server logs never contain feedback text, email addresses or keys.
      </p>

      <h2>7. Changes</h2>
      <p>If this policy changes in a way that matters, we tell account owners by email before it applies.</p>
    </>
  );
}
