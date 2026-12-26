'use client';
import { useActionState, useEffect, useMemo, useState } from 'react';
import { Button, ErrorNote, Field, Input, Notice, Select, Textarea, checkbox, hintClass, labelClass, panelClass, quietAction } from '@/components/ui';
import { countLine, type PushMessage, type Via } from '@/lib/push';
import { countAudience, sendReminder, type CountState, type SendState } from './actions';

interface Props {
  project: string;
  slug: string;
  platforms: string[];
  /** Per platform: its update message from the live rules, as push text. */
  defaults: Record<string, PushMessage>;
  vias: { value: Via; label: string }[];
}

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export function ComposeForm({ project, slug, platforms, defaults, vias }: Props) {
  const [platform, setPlatform] = useState(platforms[0] ?? '');
  const [via, setVia] = useState<Via>(vias[0]?.value ?? 'cloud');
  const [recommended, setRecommended] = useState(true);
  const [required, setRequired] = useState(true);
  const [below, setBelow] = useState('');
  const [message, setMessage] = useState<PushMessage>(defaults[platforms[0] ?? ''] ?? {});
  const [newLocale, setNewLocale] = useState('');
  const [count, setCount] = useState<CountState>({ error: null, count: null });
  // One key per composed reminder: a double click or a retry sends it once.
  const [key, setKey] = useState(newKey);
  const [state, action, pending] = useActionState<SendState, FormData>(async (prev, form) => {
    const next = await sendReminder(prev, form);
    if (next.result && next.result.status !== 'sending') setKey(newKey());
    return next;
  }, { error: null, result: null });

  const audience = useMemo(
    () => ({ platform, ...(recommended || required ? { outcomes: [...(recommended ? ['recommended'] : []), ...(required ? ['required'] : [])] } : {}), ...(below.trim() ? { below: below.trim() } : {}) }),
    [platform, recommended, required, below],
  );

  useEffect(() => {
    if (!platform) return;
    let live = true;
    const t = setTimeout(() => {
      countAudience(project, audience, via).then((c) => live && setCount(c), () => live && setCount({ error: 'Could not count right now.', count: null }));
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [project, audience, via, platform, state.result]);

  const pickPlatform = (p: string) => {
    setPlatform(p);
    setMessage(defaults[p] ?? {});
  };
  const locales = Object.keys(message);
  const setText = (locale: string, part: 'title' | 'body', value: string) => setMessage((m) => ({ ...m, [locale]: { ...(m[locale] ?? { title: '', body: '' }), [part]: value } }));
  const removeLocale = (locale: string) => setMessage(({ [locale]: _, ...rest }) => rest);
  const addLocale = () => {
    const l = newLocale.trim();
    if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/.test(l) || message[l]) return;
    setMessage((m) => ({ ...m, [l]: { title: '', body: '' } }));
    setNewLocale('');
  };

  if (!platforms.length) return <p className={hintClass}>Publish update rules with at least one platform first: reminders point to the store and version from your rules.</p>;
  if (!vias.length) return <p className={hintClass}>Set up a provider above to send.</p>;
  const ready = count.count?.ready ?? 0;

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="locales" value={locales.join(',')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Platform">
          <Select name="platform" value={platform} onChange={(e) => pickPlatform(e.target.value)}>
            {platforms.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="Send through">
          <Select name="via" value={via} onChange={(e) => setVia(e.target.value as Via)}>
            {vias.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </Select>
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className={`${labelClass} mb-1`}>Who</legend>
        <label className="flex items-center gap-2.5 text-control text-body-2">
          <input type="checkbox" name="recommended" checked={recommended} onChange={(e) => setRecommended(e.target.checked)} className={checkbox} /> Installs your rules say should update
        </label>
        <label className="flex items-center gap-2.5 text-control text-body-2">
          <input type="checkbox" name="required" checked={required} onChange={(e) => setRequired(e.target.checked)} className={checkbox} /> Installs your rules say must update
        </label>
        <label className="flex flex-wrap items-center gap-2.5 text-control text-body-2">
          <span>Or any install below</span>
          <Input name="below" value={below} onChange={(e) => setBelow(e.target.value)} placeholder="2.4.0" size="sm" mono className="w-28" aria-label="Below version" />
        </label>
        <p className={hintClass}>Only installs with a push token seen in the last 90 days. Exempt versions never get one.</p>
      </fieldset>

      <div className="space-y-3">
        <div className={labelClass}>Message</div>
        {locales.map((l) => (
          <div key={l} className={`${panelClass} space-y-2 p-3`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-label font-semibold text-ink">{l}</span>
              {locales.length > 1 ? <button type="button" className={quietAction} onClick={() => removeLocale(l)} aria-label={`Remove ${l}`}>Remove</button> : null}
            </div>
            <Input name={`title:${l}`} value={message[l]?.title ?? ''} onChange={(e) => setText(l, 'title', e.target.value)} maxLength={80} placeholder="Title" aria-label={`Title (${l})`} required />
            <Textarea name={`body:${l}`} value={message[l]?.body ?? ''} onChange={(e) => setText(l, 'body', e.target.value)} maxLength={240} rows={2} placeholder="Text" aria-label={`Text (${l})`} required />
          </div>
        ))}
        <div className="flex items-center gap-2">
          <Input value={newLocale} onChange={(e) => setNewLocale(e.target.value)} placeholder="de" size="sm" mono className="w-24" aria-label="Add a language" />
          <Button type="button" variant="secondary" size="sm" onClick={addLocale}>Add language</Button>
        </div>
        <p className={hintClass}>Each install gets its own language, else English, else the first one. Taps open the store page from your rules.</p>
      </div>

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {state.result ? (
        <Notice tone={state.result.failed || state.result.invalid ? 'warn' : 'success'}>
          <span role="status">
            {!state.result.created ? 'Already sent. ' : ''}
            {state.result.status === 'sending' ? `Sending: ${state.result.sent} so far. Press Send again to carry on.` : `Sent ${state.result.sent}${state.result.failed ? `, ${state.result.failed} failed` : ''}${state.result.invalid ? `, ${state.result.invalid} tokens no longer valid (removed)` : ''}.`}
          </span>
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !ready}>{pending ? 'Sending…' : ready ? `Send to ${ready}` : 'Send'}</Button>
        <span className={hintClass} role="status" aria-live="polite">
          {count.error ?? (count.count ? countLine(count.count, via) : 'Counting…')}
        </span>
      </div>
    </form>
  );
}
