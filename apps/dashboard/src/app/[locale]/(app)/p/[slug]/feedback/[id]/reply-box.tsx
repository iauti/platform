'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { RichTextEditor } from '@iauti/platform-editor';
import { Button, ErrorNote } from '@/components/ui';
import { sendReply, type ReplyState } from '../actions';

export function ReplyBox({ project, report, slug }: { project: string; report: string; slug: string }) {
  const t = useTranslations('Feedback');
  const [state, action, pending] = useActionState<ReplyState, FormData>(sendReply, { error: null, sent: 0 });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="report" value={report} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {/* A new key after each send empties the editor. */}
      <RichTextEditor
        key={state.sent}
        name="body"
        minLines={4}
        submitOnModEnter
        ariaLabel={t('reply.label')}
        placeholder={t('reply.placeholder')}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-label text-muted">{t('reply.hint')}</span>
        <Button type="submit" disabled={pending}>{pending ? t('reply.sending') : t('reply.send')}</Button>
      </div>
    </form>
  );
}
