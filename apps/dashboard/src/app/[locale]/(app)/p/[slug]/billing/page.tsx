import { PLANS, PLAN_IDS, plansAbove, type PlanId, type PlanLimits } from '@iauti/platform-billing';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { Button, ButtonLink, Card, CardBody, CardFoot, Notice, PageHeader, Pill, Table, hintClass, toneDot } from '@/components/ui';
import { accountFor, latestWithdrawal } from '@/lib/account';
import { billingStatus, isBillingError, needsAttention, shortDate, usageRows, type UsageRow } from '@/lib/billing';
import { PRICES } from '@/lib/landing';
import { dateTime, num } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { money, withdrawalState } from '@/lib/withdrawal';
import { manageBilling, upgrade } from './actions';

type T = Awaited<ReturnType<typeof getTranslations<'Billing'>>>;

export async function generateMetadata() {
  const t = await getTranslations('Billing');
  return { title: t('title') };
}

type Search = Promise<Record<string, string | string[] | undefined>>;

const SUPPORT_EMAIL = 'support@iautilabs.com';

export default async function Billing({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Search }) {
  const { slug } = await params;
  const search = await searchParams;
  const [t, locale, format] = await Promise.all([getTranslations('Billing'), getLocale(), getFormatter()]);
  const { supabase, project, user } = await projectBySlug(slug);
  const { account, entitlements, usage } = await accountFor(supabase, project.account_id);
  const isOwner = account?.owner_id === user.id;
  const attention = needsAttention(account);
  const rows = usageRows(entitlements, usage);
  // The actions send a code; anything else in the query is not shown.
  const error = isBillingError(search.error) ? t(`errors.${search.error}`, { email: SUPPORT_EMAIL }) : null;
  const withdrawal = withdrawalState({ account, isOwner, withdrawal: isOwner ? await latestWithdrawal(supabase, account?.id ?? null) : null });
  const status = billingStatus(account);
  const eur = (amount: number) => format.number(amount, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <div className="space-y-6">
        {search.checkout === 'success' ? <Notice tone="success">{t('checkout.success')}</Notice> : null}
        {search.checkout === 'cancelled' ? <Notice tone="info">{t('checkout.cancelled')}</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {withdrawal?.kind === 'received' ? (
          <Notice tone="success">
            {t('withdraw.received', { at: dateTime(withdrawal.at, locale), email: withdrawal.email })}{' '}
            {withdrawal.refund ? t('withdraw.refund', { amount: money(withdrawal.refund.minor, withdrawal.refund.currency, locale) }) : t('withdraw.noRefund')}
          </Notice>
        ) : null}

        <Card title={t('plan.title')} actions={<Pill tone={entitlements.plan !== 'free' ? 'accent' : 'neutral'}>{entitlements.planName}</Pill>}>
          <CardBody className="space-y-4">
            <p className="text-body text-ink">{t(`status.${status.key}`, { plan: status.plan, paid: status.paid, end: status.end ? shortDate(status.end, locale) : '' })}</p>
            {isOwner ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {attention ? (
                  <form action={manageBilling}>
                    <input type="hidden" name="slug" value={slug} />
                    <Button type="submit">{t('plan.fixPayment')}</Button>
                  </form>
                ) : (
                  <div className="w-full divide-y divide-line">
                    {upgrades(entitlements.plan, account?.has_billing && entitlements.plan !== 'free', t, eur).map((row) => (
                      <div key={row.plan} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                        <div>
                          <p className="font-semibold text-ink">{t('plan.upgradeTo', { plan: row.name })}</p>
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
                    <Button type="submit" variant="secondary">{t('plan.manage')}</Button>
                  </form>
                ) : null}
              </div>
            ) : (
              <p className={hintClass}>{t('plan.ownerOnly')}</p>
            )}
          </CardBody>
          {withdrawal?.kind === 'offer' ? (
            <CardBody className="space-y-3 border-t border-line">
              <p className="text-body text-ink">{t('withdraw.offer', { deadline: dateTime(withdrawal.deadline, locale) })}</p>
              <ButtonLink href={`/p/${slug}/billing/withdraw`} variant="secondary">{t('withdraw.button')}</ButtonLink>
            </CardBody>
          ) : null}
          <CardFoot>{t('plan.foot')}</CardFoot>
        </Card>

        <Card title={t('usage.title')}>
          <Table head={['', t('usage.used'), t('usage.included')]}>
            {rows.map((r) => {
              const { value, limit } = usageText(r, t, locale);
              return (
                <tr key={r.id}>
                  <td className="font-semibold text-ink">{t(`usage.rows.${r.id}`)}</td>
                  <td className="w-full">
                    <div className="flex items-center gap-3">
                      <span className="whitespace-nowrap tabular-nums">{value}</span>
                      {r.share !== null ? (
                        <span aria-hidden className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-track">
                          <span className={`block h-full rounded-full ${r.level === 'over' ? toneDot.danger : r.level === 'near' ? toneDot.warn : toneDot.accent}`} style={{ width: `${Math.round(r.share * 100)}%` }} />
                        </span>
                      ) : null}
                      {r.level !== 'ok' ? <Pill tone={r.level === 'over' ? 'danger' : 'warn'}>{r.level === 'over' ? t('usage.over') : t('usage.near')}</Pill> : null}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-muted tabular-nums">{limit}</td>
                </tr>
              );
            })}
          </Table>
          <CardFoot>{t('usage.foot')}</CardFoot>
        </Card>

        <Card title={t('compare.title')}>
          <Table head={['', ...PLAN_IDS.map((id) => PLANS[id].name)]}>
            {compare(t, locale).map((c) => (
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

/** A usage row's "Used" and "Included" cells. */
function usageText(r: UsageRow, t: T, locale: string): { value: string; limit: string } {
  switch (r.id) {
    case 'apps':
      return { value: num(r.used, locale), limit: r.limit === null ? t('usage.unlimited') : num(r.limit, locale) };
    case 'installs':
      return { value: num(r.used, locale), limit: num(r.limit ?? 0, locale) };
    case 'screenshots':
      return { value: r.included ? t('usage.isIncluded') : t('usage.notIncluded'), limit: '' };
    case 'history':
      return { value: t('usage.days', { count: r.limit ?? 0 }), limit: '' };
    case 'team':
      return { value: r.included ? t('usage.besidesOwner', { count: num(r.used, locale) }) : t('usage.ownerOnly'), limit: '' };
    case 'push':
      return { value: r.included ? t('usage.cloudDelivery') : t('usage.ownProvider'), limit: '' };
  }
}

/**
 * The upgrade offers: one row per plan above the account's, none drawn as selected (the current
 * plan is the pill in the card's header). On Free, a monthly and a yearly button with their prices
 * (Checkout); on a paid plan one button per plan, which opens the portal's plan change (interval
 * kept by Stripe, prorated).
 */
function upgrades(plan: PlanId, paying: boolean | undefined, t: T, eur: (amount: number) => string) {
  return plansAbove(plan).map((id) => {
    const price = PRICES[id as keyof typeof PRICES];
    return {
      plan: id,
      name: PLANS[id].name,
      tagline: t(`taglines.${id}`),
      options: paying
        ? [{ interval: 'month' as const, label: t('plan.changeTo', { plan: PLANS[id].name }) }]
        : [
            { interval: 'month' as const, label: t('plan.perMonth', { price: eur(price.month) }) },
            { interval: 'year' as const, label: t('plan.perYear', { price: eur(price.year) }) },
          ],
    };
  });
}

/** The plan comparison's rows. */
function compare(t: T, locale: string): { label: string; value: (e: PlanLimits) => string }[] {
  const yes = (b: boolean) => (b ? t('compare.yes') : t('compare.no'));
  return [
    { label: t('usage.rows.apps'), value: (e) => (e.apps === null ? t('usage.unlimited') : num(e.apps, locale)) },
    { label: t('usage.rows.installs'), value: (e) => t('compare.installs', { count: num(e.monthlyActiveInstalls, locale) }) },
    { label: t('usage.rows.screenshots'), value: (e) => yes(e.screenshots) },
    { label: t('usage.rows.history'), value: (e) => (e.historyDays >= 365 ? t('compare.year') : t('usage.days', { count: e.historyDays })) },
    { label: t('usage.rows.team'), value: (e) => yes(e.teamMembers) },
    { label: t('usage.rows.push'), value: (e) => (e.cloudPush ? t('compare.cloudPush') : t('compare.ownPush')) },
  ];
}
