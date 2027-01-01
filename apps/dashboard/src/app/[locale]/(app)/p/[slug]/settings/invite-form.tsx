'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { CopyButton } from '@/components/copy-button';
import { Button, Code, ErrorNote, Input, Notice } from '@/components/ui';
import { inviteMember, type InviteState } from './actions';

export function InviteForm({ project, slug }: { project: string; slug: string }) {
  const t = useTranslations('Settings.team');
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMember, { error: null, sent: null });
  const b = (chunks: React.ReactNode) => <b>{chunks}</b>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {state.sent ? (
        state.sent.mailed ? (
          <Notice tone="success">
            <span role="status">{t.rich('inviteSent', { email: state.sent.email, b })}</span>
          </Notice>
        ) : (
          <Notice tone="warn">
            <span role="status">{t.rich('inviteNotMailed', { email: state.sent.email, b })}</span>
            <span className="mt-2 flex min-w-0 items-center gap-2">
              <Code className="min-w-0 truncate">{state.sent.acceptUrl}</Code>
              <CopyButton text={state.sent.acceptUrl} />
            </span>
          </Notice>
        )
      ) : null}
      <div className="flex gap-2">
        <Input name="email" type="email" aria-label={t('emailLabel')} placeholder={t('emailPlaceholder')} required autoComplete="off" />
        <Button type="submit" disabled={pending}>{pending ? t('inviting') : t('invite')}</Button>
      </div>
    </form>
  );
}
