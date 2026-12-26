import type { Metadata } from 'next';
import Link from 'next/link';
import { COMPANY, LEGAL_UPDATED } from '@/lib/legal';

export const metadata: Metadata = { title: 'Data processing agreement', robots: { index: true } };

export default function Dpa() {
  return (
    <>
      <h1>Data processing agreement</h1>
      <p>Last updated {LEGAL_UPDATED}.</p>
      <p>
        This agreement (Art. 28 GDPR) is part of the <Link href="/terms">terms</Link> between you, the customer (&quot;controller&quot;), and{' '}
        {COMPANY.name}, {COMPANY.address} (&quot;processor&quot;, &quot;we&quot;). You accept it when you accept the terms; no separate signature is
        needed. If you want a countersigned copy, write to <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
      </p>

      <h2>1. Subject, duration, nature and purpose</h2>
      <p>
        We process personal data about your apps&apos; users only to provide IAUTI Platform to you: to evaluate update rules, count installs
        per version, receive and show feedback and replies, and send update reminders by push. The agreement lasts as long as you use the
        platform.
      </p>

      <h2>2. Data and people concerned</h2>
      <ul>
        <li>People: users of your apps that use our SDK, and people who write feedback through them.</li>
        <li>
          Data: a random install id, platform, app and OS version, build, locale, region, install source, sessions, update outcome, first and
          last seen; if your app sets them, a user id, traits and a push token with its type; feedback text, device and app context, an email
          address if the user gives one, replies and screenshots.
        </li>
        <li>No special categories of data (Art. 9 GDPR) are intended. Do not send them.</li>
      </ul>

      <h2>3. Your instructions</h2>
      <p>
        We process the data only on your documented instructions: these terms, your SDK configuration and what you do in the dashboard
        (for example sending a reminder or deleting a project). If we think an instruction breaks data protection law, we tell you. If the
        law requires us to process data otherwise, we tell you first unless the law forbids it.
      </p>

      <h2>4. Confidentiality and security</h2>
      <ul>
        <li>Everyone who can access the data is bound to confidentiality.</li>
        <li>
          Measures (Art. 32 GDPR): encryption in transit (TLS) and at rest by our hosting providers, row-level access rules in the database so
          members see only their projects, sign-in by email link, push provider keys encrypted with a key held outside the database, invite
          links stored only as hashes, server logs without feedback text, email addresses, push tokens or keys, and access to production limited to the owner.
        </li>
      </ul>

      <h2>5. Sub-processors</h2>
      <p>
        You allow us to use the sub-processors listed in the <Link href="/privacy">privacy policy</Link> (§3): Supabase (EU, Frankfurt),
        Vercel (EU, Frankfurt), Brevo (EU) and, for IAUTI Cloud push delivery, Apple, Google (Firebase) and Expo. We bind them to the same
        data protection duties. We tell account owners by email at least 30 days before we add or replace one; you may object for an
        important data protection reason, and if we cannot solve it, you may end the agreement. Transfers outside the EU rest on the EU-US
        Data Privacy Framework or the EU standard contractual clauses.
      </p>

      <h2>6. Helping you</h2>
      <ul>
        <li>
          We help you answer requests from the people concerned (access, deletion, and so on): you can find, export and delete their data
          in the dashboard, and we help by email where that is not enough.
        </li>
        <li>We help you with security, breach notifications, impact assessments and consultations (Art. 32–36 GDPR), as far as we can.</li>
        <li>We tell you without undue delay, and within 48 hours, when we become aware of a personal data breach affecting your data.</li>
      </ul>

      <h2>7. End of the agreement</h2>
      <p>
        When you delete a project or your account, we delete its data within 30 days, unless the law
        requires us to keep it. Data older than the retention periods in the privacy policy (§4) is deleted on its own.
      </p>

      <h2>8. Checks</h2>
      <p>
        We give you the information needed to show that we meet these duties. You may audit us, or have an auditor bound to confidentiality
        do so, after reasonable notice and at most once a year unless there was a breach; you bear its costs.
      </p>

      <h2>9. Order of precedence</h2>
      <p>For processing of personal data, this agreement prevails over the terms where they differ.</p>
    </>
  );
}
