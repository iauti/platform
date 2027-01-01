'use client';
import { useActionState, useRef } from 'react';
import { CopyButton } from '@/components/copy-button';
import { Button, Code, ErrorNote, Field, FileTextarea, Input, Notice } from '@/components/ui';
import { keyIdFromP8Name, PROVIDER_INFO, type Provider } from '@/lib/push';
import { saveProvider, type ProviderState } from './actions';

/** Write-only: fields start empty every time; saving replaces what is stored. */
export function ProviderForm({ project, slug, provider, configured }: { project: string; slug: string; provider: Provider; configured: boolean }) {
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
          <span role="status">Saved. Your signing secret, shown only now. Check <code className="font-mono">x-iauti-signature</code> with it:</span>
          <span className="mt-2 flex min-w-0 items-center gap-2">
            <Code className="min-w-0 truncate">{state.signingSecret}</Code>
            <CopyButton text={state.signingSecret} />
          </span>
        </Notice>
      ) : state.saved ? (
        <Notice tone="success"><span role="status">{state.saved}.</span></Notice>
      ) : null}
      {info.fields.map((f) => (
        <Field key={f.name} label={`${f.label}${f.optional ? ' (optional)' : ''}`} hint={f.hint}>
          {(id, describedBy) =>
            f.kind === 'textarea' ? (
              <FileTextarea id={id} aria-describedby={describedBy} name={f.name} rows={4} mono accept={f.accept} placeholder={f.placeholder} required={!f.optional} spellCheck={false} onFile={fromFile} />
            ) : (
              <Input id={id} aria-describedby={describedBy} name={f.name} type={f.kind === 'secret' ? 'password' : 'text'} mono={f.kind !== 'text'} placeholder={f.placeholder} required={!f.optional} spellCheck={false} />
            )
          }
        </Field>
      ))}
      <Button type="submit" size="sm" disabled={pending}>{pending ? 'Checking…' : configured ? 'Replace' : 'Save'}</Button>
    </form>
  );
}
