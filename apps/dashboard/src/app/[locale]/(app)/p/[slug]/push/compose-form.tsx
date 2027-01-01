'use client';
import { useActionState, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, ErrorNote, Field, Input, Notice, Select, Textarea, checkbox, hintClass, labelClass, panelClass, quietAction } from '@/components/ui';
import { num } from '@/lib/format';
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
  const t = useTranslations('Push');
  const locale = useLocale();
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
    const timer = setTimeout(() => {
      countAudience(project, audience, via).then((c) => live && setCount(c), () => live && setCount({ error: t('compose.countFailed'), count: null }));
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [project, audience, via, platform, state.result, t]);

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

  if (!platforms.length) return <p className={hintClass}>{t('compose.noPlatforms')}</p>;
  if (!vias.length) return <p className={hintClass}>{t('compose.noVias')}</p>;
  const ready = count.count?.ready ?? 0;

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="locales" value={locales.join(',')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('compose.platform')}>
          <Select name="platform" value={platform} onChange={(e) => pickPlatform(e.target.value)}>
            {platforms.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label={t('compose.via')}>
          <Select name="via" value={via} onChange={(e) => setVia(e.target.value as Via)}>
            {vias.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </Select>
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className={`${labelClass} mb-1`}>{t('compose.who')}</legend>
        <label className="flex items-center gap-2.5 text-control text-body-2">
          <input type="checkbox" name="recommended" checked={recommended} onChange={(e) => setRecommended(e.target.checked)} className={checkbox} /> {t('compose.recommended')}
        </label>
        <label className="flex items-center gap-2.5 text-control text-body-2">
          <input type="checkbox" name="required" checked={required} onChange={(e) => setRequired(e.target.checked)} className={checkbox} /> {t('compose.required')}
        </label>
        <label className="flex flex-wrap items-center gap-2.5 text-control text-body-2">
          <span>{t('compose.below')}</span>
          <Input name="below" value={below} onChange={(e) => setBelow(e.target.value)} placeholder="2.4.0" size="sm" mono className="w-28" aria-label={t('compose.belowLabel')} />
        </label>
        <p className={hintClass}>{t('compose.whoHint')}</p>
      </fieldset>

      <div className="space-y-3">
        <div className={labelClass}>{t('compose.message')}</div>
        {locales.map((l) => (
          <div key={l} className={`${panelClass} space-y-2 p-3`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-label font-semibold text-ink">{l}</span>
              {locales.length > 1 ? <button type="button" className={quietAction} onClick={() => removeLocale(l)} aria-label={t('compose.removeLabel', { locale: l })}>{t('compose.remove')}</button> : null}
            </div>
            <Input name={`title:${l}`} value={message[l]?.title ?? ''} onChange={(e) => setText(l, 'title', e.target.value)} maxLength={80} placeholder={t('compose.titlePlaceholder')} aria-label={t('compose.titleLabel', { locale: l })} required />
            <Textarea name={`body:${l}`} value={message[l]?.body ?? ''} onChange={(e) => setText(l, 'body', e.target.value)} maxLength={240} rows={2} placeholder={t('compose.bodyPlaceholder')} aria-label={t('compose.bodyLabel', { locale: l })} required />
          </div>
        ))}
        <div className="flex items-center gap-2">
          <Input value={newLocale} onChange={(e) => setNewLocale(e.target.value)} placeholder="de" size="sm" mono className="w-24" aria-label={t('compose.addLabel')} />
          <Button type="button" variant="secondary" size="sm" onClick={addLocale}>{t('compose.add')}</Button>
        </div>
        <p className={hintClass}>{t('compose.messageHint')}</p>
      </div>

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {state.result ? (
        <Notice tone={state.result.failed || state.result.invalid ? 'warn' : 'success'}>
          <span role="status">
            {!state.result.created ? `${t('compose.alreadySent')} ` : ''}
            {state.result.status === 'sending'
              ? t('compose.sendingSoFar', { sent: num(state.result.sent, locale) })
              : `${t('compose.sent', { sent: num(state.result.sent, locale) })}${state.result.failed ? t('compose.failed', { failed: num(state.result.failed, locale) }) : ''}${state.result.invalid ? t('compose.invalid', { invalid: num(state.result.invalid, locale) }) : ''}.`}
          </span>
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !ready}>{pending ? t('compose.sending') : ready ? t('compose.sendTo', { count: num(ready, locale) }) : t('compose.send')}</Button>
        <span className={hintClass} role="status" aria-live="polite">
          {count.error ?? (count.count ? countLine(t, count.count, via) : t('compose.counting'))}
        </span>
      </div>
    </form>
  );
}
