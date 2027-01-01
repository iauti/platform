'use client';
import { useActionState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { Button, Code, ErrorNote, Input, Notice } from '@/components/ui';
import { inviteMember, type InviteState } from './actions';

export function InviteForm({ project, slug }: { project: string; slug: string }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMember, { error: null, sent: null });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {state.sent ? (
        state.sent.mailed ? (
          <Notice tone="success">
            <span role="status">Invite sent to <b>{state.sent.email}</b>. The link works for 7 days.</span>
          </Notice>
        ) : (
          <Notice tone="warn">
            <span role="status">The invite for <b>{state.sent.email}</b> is ready, but the mail did not go out. Send them this link yourself (it works only for that address):</span>
            <span className="mt-2 flex min-w-0 items-center gap-2">
              <Code className="min-w-0 truncate">{state.sent.acceptUrl}</Code>
              <CopyButton text={state.sent.acceptUrl} />
            </span>
          </Notice>
        )
      ) : null}
      <div className="flex gap-2">
        <Input name="email" type="email" aria-label="Email to invite" placeholder="teammate@company.com" required autoComplete="off" />
        <Button type="submit" disabled={pending}>{pending ? 'Inviting…' : 'Invite'}</Button>
      </div>
    </form>
  );
}
