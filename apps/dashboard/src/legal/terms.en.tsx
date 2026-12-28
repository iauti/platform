import { Updated, foundingLockDate, planPrices } from './parts';
import { Link } from '@/i18n/navigation';
import { COMPANY } from '@/lib/legal';

export async function TermsEn() {
  const { indie, pro, studio } = await planPrices();
  const lockUntil = await foundingLockDate();
  return (
    <>
      <h1>Terms of service</h1>
      <Updated />
      <p>
        These terms are the agreement between you and {COMPANY.name}, the company behind {COMPANY.brand} (&quot;we&quot;, see the <Link href="/imprint">imprint</Link>) for using IAUTI
        Platform: the dashboard at platform.iautilabs.com, its API and the SDKs your apps use with it. By signing in you accept them. If you use
        the platform for a company, you accept them for that company.
      </p>

      <h2>1. The service</h2>
      <p>
        IAUTI Platform is software as a service for app developers: update rules your apps read on launch, version and install statistics, an
        inbox for feedback from your users, and push reminders to update. We may improve and change it; we tell you in advance by email about changes that take features away
        from a paid plan.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>You sign in with a code or link sent to your email address. Keep access to that address safe: whoever can read it can sign in.</li>
        <li>You are responsible for what happens in your account and in the projects you own, including the members you invite.</li>
        <li>
          You must be at least 18. Businesses and consumers may use the platform; where a rule differs for consumers (people acting
          outside their trade or profession), these terms say so.
        </li>
      </ul>

      <h2>3. Plans and prices</h2>
      <ul>
        <li>
          <b>Free</b>: one app, 1,000 monthly active installs, 30 days of history, no team members, no screenshots with feedback. No payment.
        </li>
        <li>
          <b>Indie</b>: {indie.monthly} per month or {indie.yearly} per year, including any VAT that applies. Three apps, 5,000 monthly active
          installs, 90 days of history, screenshots with feedback, and push reminders delivered by us (Apple, Firebase and Expo push),
          automatic reminders and delivery stats. No team members.
        </li>
        <li>
          <b>Pro</b>: {pro.monthly} per month or {pro.yearly} per year, including any VAT that applies. Unlimited apps, 25,000 monthly active installs, 365 days of history, team
          members, screenshots with feedback, and push reminders delivered by us (Apple, Firebase and Expo push), automatic reminders and
          delivery stats. On Free, reminders go through your own webhook or OneSignal.
        </li>
        <li>
          <b>Studio</b>: {studio.monthly} per month or {studio.yearly} per year, including any VAT that applies. Everything in Pro, with 100,000
          monthly active installs. For more, write to us for a quote.
        </li>
        <li>
          Monthly active installs are installs that checked in during the last 30 days, across all apps of the account, counted once a day.
          Above your plan&apos;s limit, update checks, check-ins and feedback keep working. We tell you by email when you reach 80% and 100%
          of the limit. If your apps stay above it for 7 days, or go above 120% of it, we stop storing screenshots with new feedback and
          pause push reminders delivered by us (including automatic ones) until your apps are back under the limit or you move to a larger
          plan. Reminders through your own webhook or OneSignal keep working. We never charge more than your plan&apos;s price for this.
        </li>
        <li>
          Founding price: a subscription to Indie or Studio started on or before {lockUntil} keeps the price it started with for as long as it
          runs without a break, whatever later price changes say. It ends if the subscription ends or moves to another plan.
        </li>
      </ul>

      <h2>4. Payment, renewal and cancellation</h2>
      <ul>
        <li>Paid plans are paid in advance through Stripe, our payment provider, for each month or year, and renew automatically until you cancel.</li>
        <li>
          You can move between paid plans at any time in the dashboard (Billing). The new plan starts at once; Stripe credits the unused part of
          the old plan against the new one.
        </li>
        <li>
          You can cancel at any time in the dashboard (Billing → Manage billing). The plan stays on until the end of the period you paid for, then the
          account moves to Free. Paid periods are not refunded, unless the law requires it.
        </li>
        <li>If a payment fails, Stripe retries for some days. If it keeps failing, the subscription ends and the account moves to Free.</li>
        <li>
          VAT: Austrian VAT for customers in Austria; for consumers elsewhere in the EU, the VAT of their country. Businesses in another EU
          country that enter a valid VAT ID pay no VAT (reverse charge) and the same total price. Invoices come from Stripe by email.
        </li>
        <li>
          Price changes apply from your next period, and we tell you at least 30 days before by email; you can cancel before they apply. If
          you are a consumer, a higher price applies only if you agree to it; if you do not, we may end the subscription at the end of a paid
          period with 30 days&apos; notice.
        </li>
        <li>Moving to Free deletes no data; the Free limits apply again, for example 30 days of history and no team members.</li>
      </ul>

      <h2>4a. Right of withdrawal for consumers</h2>
      <p>
        If you are a consumer, you can withdraw from a paid subscription within 14 days of the day you subscribe, without giving a reason. Tell
        us by email to <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> (for example: &quot;I withdraw from my IAUTI Platform
        subscription&quot;), with the email address you sign in with, or use the &quot;Withdraw from contract here&quot; button on the
        billing page in the dashboard. You may use the model withdrawal form (Annex I B of the
        Austrian Distance and Off-Premises Contracts Act, FAGG), but you do not have to.
      </p>
      <p>
        When you subscribe you ask us to start the plan right away. If you then withdraw, we refund what you paid within 14 days, minus the share for
        the days the plan was on before you told us, to the payment method you used. Your account moves to Free.
      </p>

      <h2>5. Your data and your users&apos; data</h2>
      <ul>
        <li>What your apps and team send to the platform stays yours. We use it only to run the service for you.</li>
        <li>
          For data about your app&apos;s users (installs, feedback, replies), you are the controller and we process it on your behalf, as described
          in our <Link href="/privacy">privacy policy</Link>. You make sure you may send it to us and tell your users about it.{' '}
          Our <Link href="/dpa">data processing agreement</Link> (Art. 28 GDPR) is part of these terms.
        </li>
        <li>
          Push reminders: we process your users&apos; push tokens on your behalf, only to send the reminders you start or switch on. You make
          sure your app asked for permission to send notifications, and you are responsible for the push keys and provider accounts you add
          (Apple, Firebase, Expo, OneSignal or your webhook) and for what your webhook does with the data we send it. We store your keys
          encrypted and use them only to send your reminders.
        </li>
      </ul>

      <h2>6. Fair use</h2>
      <p>
        Do not use the platform for anything unlawful, to send content you have no right to, to send push messages that are not update
        reminders (no advertising or marketing), or in a way that harms the service or other customers (for example load far above your plan, or probing other accounts). We may suspend an account that does, after a warning
        where that is reasonable.
      </p>

      <h2>7. Availability and liability</h2>
      <ul>
        <li>
          We work to keep the platform available but do not promise uninterrupted service. Apps using the SDK keep working when the platform
          cannot be reached: they use the last manifest they cached.
        </li>
        <li>
          We are liable without limit for intent and gross negligence and for injury to life, body or health. For slight negligence we are liable
          only for breach of an essential obligation, limited to the damage typical and foreseeable for this kind of contract, and at most the
          fees you paid in the 12 months before the damage. Otherwise our liability is excluded.
        </li>
      </ul>

      <h2>8. Ending the agreement</h2>
      <p>
        You can stop using the platform at any time; to have your account and its data deleted, write to{' '}
        <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. We can end a Free account with 30 days&apos; notice, and a paid subscription at the
        end of a paid period with 30 days&apos; notice, or at once for a serious breach of these terms.
      </p>

      <h2>9. Law and court</h2>
      <p>
        Austrian law applies, excluding its conflict-of-law rules and the UN Convention on Contracts for the International Sale of Goods. For
        businesses, the competent court in Vienna has jurisdiction. If you are a consumer, you keep the protection of the mandatory law of the
        country where you live, and you can bring a claim in the courts there.
      </p>

      <h2>10. Contact</h2>
      <p>
        Questions about these terms: <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
      </p>
    </>
  );
}
