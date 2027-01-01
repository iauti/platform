import { getLocale, getTranslations } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import { Button, ButtonLink, Card, CardBody, Field, Input, Notice, PageHeader } from '@/components/ui';
import { accountFor, latestWithdrawal } from '@/lib/account';
import { shortDate } from '@/lib/billing';
import { COMPANY } from '@/lib/legal';
import { projectBySlug } from '@/lib/projects';
import { isWithdrawError, withdrawalState } from '@/lib/withdrawal';
import { withdraw } from '../actions';

export async function generateMetadata() {
  const t = await getTranslations('Billing');
  return { title: t('withdraw.title') };
}

type Search = Promise<Record<string, string | string[] | undefined>>;

/** The step behind "Withdraw from contract here": name, the contract, the email, then confirm. */
export default async function Withdraw({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Search }) {
  const { slug } = await params;
  const search = await searchParams;
  const [t, locale] = await Promise.all([getTranslations('Billing'), getLocale()]);
  const { supabase, project, user } = await projectBySlug(slug);
  const { account } = await accountFor(supabase, project.account_id);
  const isOwner = account?.owner_id === user.id;
  const withdrawal = isOwner ? await latestWithdrawal(supabase, account?.id ?? null) : null;
  const state = withdrawalState({ account, isOwner, withdrawal });
  // Only the owner, only within the 14 days, only once: otherwise the billing page says what applies.
  if (state?.kind !== 'offer') return localRedirect({ locale, href: `/p/${slug}/billing` });
  // The action sends a code; anything else in the query is not shown.
  const error = isWithdrawError(search.error) ? t(`withdraw.errors.${search.error}`, { email: COMPANY.email }) : null;
  const { contract } = state;
  // "IAUTI Platform Pro, monthly, since 20 Dec 2026"
  const contractText = [
    t('withdraw.contract.plan', { plan: contract.plan }),
    contract.interval ? t(`withdraw.contract.${contract.interval}`) : null,
    contract.since ? t('withdraw.contract.since', { date: shortDate(contract.since, locale) }) : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <>
      <PageHeader title={t('withdraw.title')} description={t('withdraw.description')} back={{ href: `/p/${slug}/billing`, label: t('withdraw.back') }} />
      <div className="max-w-2xl space-y-6">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Card>
          <form action={withdraw}>
            <input type="hidden" name="slug" value={slug} />
            <CardBody className="space-y-5">
              <Field label={t('withdraw.nameLabel')}>
                <Input name="name" required maxLength={200} autoComplete="name" />
              </Field>
              <Field label={t('withdraw.contractLabel')}>
                <Input name="contract" value={contractText} readOnly aria-readonly />
              </Field>
              <Field label={t('withdraw.emailLabel')} hint={t('withdraw.emailHint')}>
                <Input name="email" type="email" required maxLength={320} autoComplete="email" defaultValue={user.email ?? ''} />
              </Field>
              <p className="text-body text-ink">{t('withdraw.effect')}</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button type="submit">{t('withdraw.confirm')}</Button>
                <ButtonLink href={`/p/${slug}/billing`} variant="ghost">{t('withdraw.back')}</ButtonLink>
              </div>
            </CardBody>
          </form>
        </Card>
      </div>
    </>
  );
}
