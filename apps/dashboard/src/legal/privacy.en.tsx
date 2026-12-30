import { Updated } from './parts';
import { Link } from '@/i18n/navigation';
import { COMPANY } from '@/lib/legal';

export async function PrivacyEn() {
  return (
    <>
      <h1>Privacy policy</h1>
      <Updated />
      <p>
        This explains what personal data IAUTI Platform processes, why, where, and for how long. The controller is {COMPANY.name},{' '}
        {COMPANY.address} (<Link href="/imprint">imprint</Link>). For anything about your data, write to{' '}
        <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
      </p>

      <h2>1. If you use the dashboard</h2>
      <ul>
        <li>
          <b>Your email address</b>, to sign you in (we email a code and a link, there is no password), to send the notifications you choose and billing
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
          <b>Checkout</b>: Stripe collects your billing address and, if you give one, your VAT ID, to work out VAT and to invoice. Basis: the
          contract and our legal duties (Art. 6(1)(b) and (c) GDPR).
        </li>
        <li>
          <b>Server logs</b>: our hosting providers log technical request data (such as IP address and time) for security and to fix errors,
          and keep it for a few days. Basis: our legitimate interest in a secure service (Art. 6(1)(f) GDPR).
        </li>
        <li>
          <b>Cookies</b>: only the sign-in session cookie, which the dashboard needs to work. No tracking or advertising cookies.
        </li>
        <li>
          <b>Page statistics</b>: Vercel Web Analytics counts page views (page, referrer, campaign tags such as utm_source, country, browser
          and device type) without cookies and without a profile of you; visitors are told apart for one day only by a hash that is not kept.
          Basis: our legitimate interest in knowing which pages and channels are used (Art. 6(1)(f) GDPR).
        </li>
        <li>
          <b>Error and performance monitoring</b>: when the dashboard or our server functions fail or are slow, Sentry receives the error, the
          page or route, timings and browser details, without your IP address, cookies, email or user id. We also count anonymous steps (an
          app was created, a rule was published, a checkout was started). Kept for up to 90 days. Basis: our legitimate interest in a working,
          secure service (Art. 6(1)(f) GDPR).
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
          on a paid plan, screenshots the user attaches.
        </li>
        <li>
          <b>Push reminders</b>: when the developer sends update reminders, we use the install&apos;s push token, its token type, platform,
          version, locale and user id (if set) to pick who gets one and to deliver it, and we keep a record per send: which installs were
          tried, whether the push service accepted it, a short error code and a fingerprint of the token (not the token). A token the push service reports
          as no longer valid is deleted. Reminders only ever ask to update the app, never advertise.{' '}
          Delivery records are deleted after 90 days.
        </li>
      </ul>
      <p>If you are a user of such an app, the app&apos;s developer is your contact for this data; we help them answer your request.</p>

      <h2>3. Who processes data for us</h2>
      <ul>
        <li>
          <b>Supabase</b> (database, sign-in, file storage, server functions), in the EU: Frankfurt, Germany.
        </li>
        <li>
          <b>Vercel</b> (hosting of the dashboard and its page statistics), served from Frankfurt, Germany (fra1).
        </li>
        <li>
          <b>Sentry</b> (error and performance monitoring of the dashboard and server functions), in the EU: Frankfurt, Germany.
        </li>
        <li>
          <b>Stripe</b> (payments, invoices, the customer portal). Stripe is a controller for some payment data under its own privacy policy.
        </li>
        <li>
          <b>Brevo</b> (sending email: sign-in codes and links, invites, notifications), in the EU.
        </li>
        <li>
          <b>Apple</b> (Apple Push Notification service), <b>Google</b> (Firebase Cloud Messaging) and <b>Expo</b> (Expo push service): only
          when a developer on a paid plan sends update reminders through IAUTI Cloud delivery. They receive the push token and the reminder&apos;s text.
          When a developer sends through their own webhook or OneSignal, we hand the reminder to that service on the developer&apos;s behalf;
          it is the developer&apos;s processor, not ours.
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
          The dashboard shows feedback and install history for 30 days on Free, 90 days on Indie and 365 days on Pro and Studio. Older data is deleted after 13 months on every plan: feedback threads
          without a new message, installs not seen since, and daily install counts. The extra month means a renewal or a late payment never
          loses data.
        </li>
        <li>Your account, projects and their data: as long as you have the account. When you ask us to delete it, we delete it within 30 days.</li>
        <li>Invites: unused links expire after 7 days. A record that a mail was sent (no content): about 13 months, to avoid sending it twice.</li>
        <li>Billing records: as long as accounting and tax law requires (in Austria 7 years).</li>
      </ul>

      <h2>5. Your rights</h2>
      <p>
        You can ask for access to your data, a copy, correction, deletion, restriction, and object to processing (Art. 15–21 GDPR). To delete your
        account and its data, write to <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> from the address you sign in with. You may also
        complain to a data protection authority, in Austria the Datenschutzbehörde (dsb.gv.at), or the one of the EU country where you
        live or work.
      </p>

      <h2>6. Security</h2>
      <p>
        Data is encrypted in transit, access is limited by row-level rules in the database (members see only their own projects), invite links
        are stored only as hashes, push provider keys are encrypted and never shown again, and server logs never contain feedback text,
        email addresses, push tokens, reminder text or keys.
      </p>

      <h2>7. Changes</h2>
      <p>If this policy changes in a way that matters, we tell account owners by email before it applies.</p>
    </>
  );
}
