import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import { Button, ButtonLink, Card, CardBody, Field, Input, Notice, PageHeader } from '@/components/ui';
import { accountFor, latestWithdrawal } from '@/lib/account';
import { projectBySlug } from '@/lib/projects';
import { WITHDRAWAL_COPY as COPY, withdrawalState } from '@/lib/withdrawal';
import { withdraw } from '../actions';

export const metadata: Metadata = { title: 'Withdraw from contract' };

type Search = Promise<Record<string, string | string[] | undefined>>;

/** The step behind "Withdraw from contract here": name, the contract, the email, then confirm. */
export default async function Withdraw({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Search }) {
  const { slug } = await params;
  const search = await searchParams;
  const { supabase, project, user } = await projectBySlug(slug);
  const { account } = await accountFor(supabase, project.account_id);
  const isOwner = account?.owner_id === user.id;
  const withdrawal = isOwner ? await latestWithdrawal(supabase, account?.id ?? null) : null;
  const state = withdrawalState({ account, isOwner, withdrawal });
  // Only the owner, only within the 14 days, only once: otherwise the billing page says what applies.
  if (state?.kind !== 'offer') localRedirect({ locale: await getLocale(), href: `/p/${slug}/billing` });
  const error = typeof search.error === 'string' ? search.error.slice(0, 200) : null;

  return (
    <>
      <PageHeader title={COPY.title} description={COPY.description} back={{ href: `/p/${slug}/billing`, label: COPY.back }} />
      <div className="max-w-2xl space-y-6">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Card>
          <form action={withdraw}>
            <input type="hidden" name="slug" value={slug} />
            <CardBody className="space-y-5">
              <Field label={COPY.nameLabel}>
                <Input name="name" required maxLength={200} autoComplete="name" />
              </Field>
              <Field label={COPY.contractLabel}>
                <Input name="contract" value={state.contract} readOnly aria-readonly />
              </Field>
              <Field label={COPY.emailLabel} hint={COPY.emailHint}>
                <Input name="email" type="email" required maxLength={320} autoComplete="email" defaultValue={user.email ?? ''} />
              </Field>
              <p className="text-body text-ink">{COPY.effect}</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button type="submit">{COPY.confirm}</Button>
                <ButtonLink href={`/p/${slug}/billing`} variant="ghost">{COPY.back}</ButtonLink>
              </div>
            </CardBody>
          </form>
        </Card>
      </div>
    </>
  );
}
