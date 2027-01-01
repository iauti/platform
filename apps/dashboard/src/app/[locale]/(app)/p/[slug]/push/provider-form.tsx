'use client';
import { useActionState, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { CopyButton } from '@/components/copy-button';
import { Button, Code, ErrorNote, Field, FileTextarea, Input, Notice } from '@/components/ui';
import { keyIdFromP8Name, PROVIDER_INFO, type Provider } from '@/lib/push';
import { saveProvider, type ProviderState } from './actions';

/** Write-only: fields start empty every time; saving replaces what is stored. */
export function ProviderForm({ project, slug, provider, configured }: { project: string; slug: string; provider: Provider; configured: boolean }) {
  const t = useTranslations('Push');
  const [state, action, pending] = useActionState<ProviderState, FormData>(saveProvider, { error: null, saved: null, signingSecret: null });
  const info = PROVIDER_INFO[provider];
  const form = useRef<HTMLFormElement>(null);
  /** An Apple key file names its key id; fill the Key ID field when it is still empty. */
  const fromFile = ({ name }: { name: string }) => {
    const keyId = form.current?.elements.namedItem('keyId');
    const id = keyIdFromP8Name(name);
    if (id && keyId instanceof HTMLInputElement && !keyId.value) keyId.value = id;
  };
  return (
    <form ref={form} action={action} className="space-y-3" autoComplete="off">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="provider" value={provider} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {state.signingSecret ? (
        <Notice tone="warn">
          <span role="status">{t.rich('providerForm.signingSecret', { code: (c) => <code className="font-mono">{c}</code> })}</span>
          <span className="mt-2 flex min-w-0 items-center gap-2">
            <Code className="min-w-0 truncate">{state.signingSecret}</Code>
            <CopyButton text={state.signingSecret} />
          </span>
        </Notice>
      ) : state.saved ? (
        <Notice tone="success"><span role="status">{state.saved}.</span></Notice>
      ) : null}
      {info.fields.map((f) => (
        <Field key={f.name} label={f.optional ? t('providerForm.optional', { label: t(`fields.${f.name}`) }) : t(`fields.${f.name}`)} hint={f.hint ? t(`fieldHints.${f.hint}`) : undefined}>
          {(id, describedBy) =>
            f.kind === 'textarea' ? (
              <FileTextarea id={id} aria-describedby={describedBy} name={f.name} rows={4} mono accept={f.accept} placeholder={f.placeholder} required={!f.optional} spellCheck={false} onFile={fromFile} />
            ) : (
              <Input id={id} aria-describedby={describedBy} name={f.name} type={f.kind === 'secret' ? 'password' : 'text'} mono={f.kind !== 'text'} placeholder={f.placeholder} required={!f.optional} spellCheck={false} />
            )
          }
        </Field>
      ))}
      <Button type="submit" size="sm" disabled={pending}>{pending ? t('providerForm.checking') : configured ? t('providerForm.replace') : t('providerForm.save')}</Button>
    </form>
  );
}
