import { PLANS, PLAN_IDS, plansAbove, type PlanId, type PlanLimits } from '@iauti/platform-billing';
import type { Metadata } from 'next';
import { Button, ButtonLink, Card, CardBody, CardFoot, Notice, PageHeader, Pill, Table, hintClass, toneDot } from '@/components/ui';
import { accountFor, latestWithdrawal } from '@/lib/account';
import { needsAttention, statusLine, usageRows } from '@/lib/billing';
import { PRICES } from '@/lib/landing';
import { num } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { WITHDRAWAL_COPY, withdrawalState } from '@/lib/withdrawal';
import { manageBilling, upgrade } from './actions';

export const metadata: Metadata = { title: 'Billing' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function Billing({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Search }) {
  const { slug } = await params;
  const search = await searchParams;
  const { supabase, project, user } = await projectBySlug(slug);
  const { account, entitlements, usage } = await accountFor(supabase, project.account_id);
  const isOwner = account?.owner_id === user.id;
  const attention = needsAttention(account);
  const rows = usageRows(entitlements, usage);
  const error = typeof search.error === 'string' ? search.error.slice(0, 200) : null;
  const withdrawal = withdrawalState({ account, isOwner, withdrawal: isOwner ? await latestWithdrawal(supabase, account?.id ?? null) : null });

  return (
    <>
      <PageHeader title="Billing" description="Your plan, what it includes and what your apps use. Plans cover every app the account owns." />
      <div className="space-y-6">
        {search.checkout === 'success' ? <Notice tone="success">Thank you! Your plan turns on as soon as Stripe confirms the payment, usually within seconds. Reload if it still says Free.</Notice> : null}
        {search.checkout === 'cancelled' ? <Notice tone="info">Checkout was cancelled; nothing was charged.</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {withdrawal?.kind === 'received' ? (
          <Notice tone="success">
            {withdrawal.text} {withdrawal.refund}
          </Notice>
        ) : null}

        <Card title="Plan" actions={<Pill tone={entitlements.plan !== 'free' ? 'accent' : 'neutral'}>{entitlements.planName}</Pill>}>
          <CardBody className="space-y-4">
            <p className="text-body text-ink">{statusLine(account)}</p>
            {isOwner ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {attention ? (
                  <form action={manageBilling}>
                    <input type="hidden" name="slug" value={slug} />
                    <Button type="submit">Fix the payment</Button>
                  </form>
                ) : (
                  <div className="w-full divide-y divide-line">
                    {upgrades(entitlements.plan, account?.has_billing && entitlements.plan !== 'free').map((row) => (
                      <div key={row.plan} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                        <div>
                          <p className="font-semibold text-ink">Upgrade to {row.name}</p>
                          <p className={hintClass}>{row.tagline}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {row.options.map((u) => (
                            <form key={u.interval} action={upgrade}>
                              <input type="hidden" name="slug" value={slug} />
                              <input type="hidden" name="plan" value={row.plan} />
                              <input type="hidden" name="interval" value={u.interval} />
                              <Button type="submit" variant="secondary">{u.label}</Button>
                            </form>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {account?.has_billing && !attention ? (
                  <form action={manageBilling}>
                    <input type="hidden" name="slug" value={slug} />
                    <Button type="submit" variant="secondary">Manage billing</Button>
                  </form>
                ) : null}
              </div>
            ) : (
              <p className={hintClass}>Only the account owner can change the plan. This app belongs to their account.</p>
            )}
          </CardBody>
          {withdrawal?.kind === 'offer' ? (
            <CardBody className="space-y-3 border-t border-line">
              <p className="text-body text-ink">{WITHDRAWAL_COPY.offer(withdrawal.deadline)}</p>
              <ButtonLink href={`/p/${slug}/billing/withdraw`} variant="secondary">{WITHDRAWAL_COPY.button}</ButtonLink>
            </CardBody>
          ) : null}
          <CardFoot>Prices in EUR are shown in Stripe Checkout; a change between paid plans is prorated by Stripe. Invoices, receipts, card and cancellation are in Manage billing.</CardFoot>
        </Card>

        <Card title="Usage">
          <Table head={['', 'Used', 'Included']}>
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="font-semibold text-ink">{r.label}</td>
                <td className="w-full">
                  <div className="flex items-center gap-3">
                    <span className="whitespace-nowrap tabular-nums">{r.value}</span>
                    {r.share !== null ? (
                      <span aria-hidden className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-track">
                        <span className={`block h-full rounded-full ${r.level === 'over' ? toneDot.danger : r.level === 'near' ? toneDot.warn : toneDot.accent}`} style={{ width: `${Math.round(r.share * 100)}%` }} />
                      </span>
                    ) : null}
                    {r.level !== 'ok' ? <Pill tone={r.level === 'over' ? 'danger' : 'warn'}>{r.level === 'over' ? 'over' : 'near limit'}</Pill> : null}
                  </div>
                </td>
                <td className="whitespace-nowrap text-muted tabular-nums">{r.limit}</td>
              </tr>
            ))}
          </Table>
          <CardFoot>Monthly active installs are installs that checked in during the last 30 days, across all apps of the account. Over the limit update checks and feedback keep working. After 7 days over it, or above 120% of it, screenshots with feedback and IAUTI Cloud push pause until you are back under the limit or on a larger plan. More than 100,000? Write to us for a quote.</CardFoot>
        </Card>

        <Card title="Plans">
          <Table head={['', ...PLAN_IDS.map((id) => PLANS[id].name)]}>
            {COMPARE.map((c) => (
              <tr key={c.label}>
                <td className="font-semibold text-ink">{c.label}</td>
                {PLAN_IDS.map((id) => (
                  <td key={id} className="whitespace-nowrap">{c.value(PLANS[id].limits)}</td>
                ))}
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}

/**
 * The upgrade offers: one row per plan above the account's, none drawn as selected (the current
 * plan is the pill in the card's header). On Free, a monthly and a yearly button with their prices
 * (Checkout); on a paid plan one button per plan, which opens the portal's plan change (interval
 * kept by Stripe, prorated).
 */
function upgrades(plan: PlanId, paying: boolean | undefined) {
  return plansAbove(plan).map((id) => {
    const price = PRICES[id as keyof typeof PRICES];
    return {
      plan: id,
      name: PLANS[id].name,
      tagline: PLANS[id].tagline,
      options: paying
        ? [{ interval: 'month' as const, label: `Change to ${PLANS[id].name}` }]
        : [
            { interval: 'month' as const, label: `€${price.month} / month` },
            { interval: 'year' as const, label: `€${price.year} / year` },
          ],
    };
  });
}

const yes = (b: boolean) => (b ? 'Yes' : '–');
const COMPARE: { label: string; value: (e: PlanLimits) => string }[] = [
  { label: 'Apps', value: (e) => (e.apps === null ? 'Unlimited' : num(e.apps)) },
  { label: 'Monthly active installs', value: (e) => `~${num(e.monthlyActiveInstalls)}` },
  { label: 'Screenshots with feedback', value: (e) => yes(e.screenshots) },
  { label: 'History', value: (e) => (e.historyDays >= 365 ? '1 year' : `${e.historyDays} days`) },
  { label: 'Team members', value: (e) => yes(e.teamMembers) },
  { label: 'Push reminders', value: (e) => (e.cloudPush ? 'Sent for you, automatic, with stats' : 'Through your webhook or OneSignal') },
];
