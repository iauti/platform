'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Pill, eyebrow, panelClass } from '@/components/ui';
import { describeWhen, isObj, OUTCOMES, setKey, VERSION_RE, type Obj, type Outcome } from '@/lib/manifest-form';
import { ConditionEditor } from './condition-editor';
import { Field, ImageField, ItemActions, LocalizedFields, move, Select, TextInput, Toggle, useWhenWords } from './fields';

const OUTCOME_TONE = { none: 'neutral', notice: 'info', recommended: 'warn', required: 'danger', block: 'danger' } as const;

const nextId = (list: Obj[], prefix: string) => {
  let n = list.length + 1;
  while (list.some((x) => x.id === `${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
};

/** Collapsed: one line a person can read. Open: the full editor. */
function Item({ summary, open, onToggle, actions, children }: { summary: React.ReactNode; open: boolean; onToggle: () => void; actions: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={`${panelClass} ${open ? 'shadow-thumb' : ''}`}>
      <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-control text-left outline-none focus-visible:shadow-focus sm:flex-nowrap">
          <span aria-hidden className="text-muted">{open ? '▾' : '▸'}</span>
          {summary}
        </button>
        {actions}
      </div>
      {open ? <div className="space-y-5 border-t border-divider p-4 sm:p-5">{children}</div> : null}
    </div>
  );
}

export function RulesSection({ rules, onChange, locale, platforms, versions = [] }: { rules: Obj[]; onChange: (r: Obj[]) => void; locale: string; platforms: string[]; versions?: string[] }) {
  const t = useTranslations('Rules.rules');
  const to = useTranslations('Rules.outcomes');
  const ti = useTranslations('Rules.image');
  const words = useWhenWords();
  const known = (o: string): o is Outcome => (OUTCOMES as readonly string[]).includes(o);
  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, r: Obj) => onChange(rules.map((x, j) => (j === i ? r : x)));
  return (
    <div className="space-y-3">
      <p className="text-control text-muted">{t.rich('intro', { b: (c) => <b>{c}</b> })}</p>
      {rules.map((r, i) => {
        const outcome = String(r.outcome ?? 'recommended');
        const who = describeWhen(r.when, words);
        return (
          <Item
            key={i}
            open={open === i}
            onToggle={() => setOpen(open === i ? null : i)}
            summary={
              <>
                <span className="w-5 shrink-0 text-label text-muted tabular-nums">{i + 1}.</span>
                <Pill dot tone={OUTCOME_TONE[outcome as keyof typeof OUTCOME_TONE] ?? 'neutral'}>{known(outcome) ? to(`${outcome}.label`) : outcome}</Pill>
                <span className="font-mono text-label text-muted">{String(r.id ?? '')}</span>
                <span className="min-w-0 basis-full truncate text-control font-medium text-ink sm:basis-auto">{who ? t('when', { who }) : <span className="text-warn-fg">{t('everyone')}</span>}</span>
                {r.target ? <span className="shrink-0 font-mono text-label text-muted">→ {String(r.target)}</span> : null}
              </>
            }
            actions={<ItemActions index={i} count={rules.length} onMove={(to) => { onChange(move(rules, i, to)); setOpen(to); }} onRemove={() => { onChange(rules.filter((_, j) => j !== i)); setOpen(null); }} />}
          >
            <div className="grid gap-3 md:grid-cols-3">
              <Field label={t('id')} hint={t('idHint')}>
                <TextInput mono value={r.id as string} onChange={(v) => set(i, { ...r, id: v })} />
              </Field>
              <Field label={t('outcome')} hint={known(outcome) ? to(`${outcome}.help`) : undefined}>
                <Select value={outcome} onChange={(v) => set(i, { ...r, outcome: v })} options={[...OUTCOMES, ...(known(outcome) ? [] : [outcome])].map((k) => ({ value: k, label: known(k) ? to(`${k}.label`) : k }))} />
              </Field>
              <Field label={t('target')} hint={t('targetHint')}>
                <TextInput mono invalid={typeof r.target === 'string' && r.target !== '' && !VERSION_RE.test(r.target)} value={r.target as string} placeholder="0.2.0" onChange={(v) => set(i, setKey(r, 'target', v))} />
              </Field>
            </div>
            <div>
              <div className={`${eyebrow} mb-2`}>{t('appliesWhen')}</div>
              <ConditionEditor value={r.when} platforms={platforms} versions={versions} onChange={(w) => set(i, setKey(r, 'when', w))} />
            </div>
            <Field label={t('link')} hint={t('linkHint')}>
              <TextInput mono value={r.url as string} placeholder="https://…" onChange={(v) => set(i, setKey(r, 'url', v))} />
            </Field>
            <div>
              <div className={`${eyebrow} mb-2`}>{t('message')}</div>
              <LocalizedFields value={r.message} locale={locale} onChange={(v) => set(i, setKey(r, 'message', v))} format={r.format} onFormat={(f) => set(i, setKey(r, 'format', f === 'plain' ? undefined : f))} />
            </div>
            <ImageField value={r.image} onChange={(v) => set(i, setKey(r, 'image', v))} hint={ti('ruleHint')} />
          </Item>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => { onChange([...rules, { id: nextId(rules, 'rule'), outcome: 'recommended', when: { version: { lt: '' } } }]); setOpen(rules.length); }}>{t('add')}</Button>
        <Button variant="secondary" size="sm" onClick={() => { onChange([...rules, { id: nextId(rules, 'kill'), outcome: 'block', when: { version: { eq: '' } } }]); setOpen(rules.length); }}>{t('addKill')}</Button>
        <Button variant="secondary" size="sm" onClick={() => { onChange([...rules, { id: nextId(rules, 'rollout'), outcome: 'recommended', when: { version: { lt: '' }, rollout: 10 } }]); setOpen(rules.length); }}>{t('addStaged')}</Button>
      </div>
    </div>
  );
}

export function NoticesSection({ notices, onChange, locale, platforms }: { notices: Obj[]; onChange: (n: Obj[]) => void; locale: string; platforms: string[] }) {
  const t = useTranslations('Rules.notices');
  const tr = useTranslations('Rules.rules');
  const words = useWhenWords();
  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, n: Obj) => onChange(notices.map((x, j) => (j === i ? n : x)));
  return (
    <div className="space-y-3">
      <p className="text-control text-muted">{t('intro')}</p>
      {notices.map((n, i) => {
        const txt = isObj(n.text) ? (n.text as Record<string, { title?: string }>) : {};
        const title = txt[locale]?.title ?? txt.en?.title ?? Object.values(txt)[0]?.title ?? '';
        const who = describeWhen(n.when, words);
        const style = String(n.style ?? 'banner');
        return (
          <Item
            key={i}
            open={open === i}
            onToggle={() => setOpen(open === i ? null : i)}
            summary={
              <>
                <Pill tone="info">{style === 'banner' ? t('banner') : style === 'sheet' ? t('sheet') : style}</Pill>
                <span className="truncate text-control font-semibold text-ink">{title || <span className="font-normal text-muted">{t('noTitle')}</span>}</span>
                <span className="truncate text-label text-muted">{who ? tr('when', { who }) : tr('everyone')}</span>
              </>
            }
            actions={<ItemActions index={i} count={notices.length} onMove={(to) => { onChange(move(notices, i, to)); setOpen(to); }} onRemove={() => { onChange(notices.filter((_, j) => j !== i)); setOpen(null); }} />}
          >
            <div className="grid gap-3 md:grid-cols-3">
              <Field label={tr('id')} hint={t('idHint')}>
                <TextInput mono value={n.id as string} onChange={(v) => set(i, { ...n, id: v })} />
              </Field>
              <Field label={t('style')}>
                <Select value={(n.style as string) ?? 'banner'} onChange={(v) => set(i, { ...n, style: v })} options={[{ value: 'banner', label: t('styleBanner') }, { value: 'sheet', label: t('styleSheet') }]} />
              </Field>
              <div className="pt-6">
                <Toggle checked={n.dismissible !== false} onChange={(v) => set(i, v ? setKey(n, 'dismissible', undefined) : { ...n, dismissible: false })} label={t('dismissible')} />
              </div>
            </div>
            <LocalizedFields value={n.text} locale={locale} onChange={(v) => set(i, { ...n, text: v ?? {} })} labels={{ action: t('buttonWithLink') }} format={n.format} onFormat={(f) => set(i, setKey(n, 'format', f === 'plain' ? undefined : f))} />
            <Field label={tr('link')}>
              <TextInput mono value={n.url as string} placeholder="https://status.example.com" onChange={(v) => set(i, setKey(n, 'url', v))} />
            </Field>
            <div>
              <div className={`${eyebrow} mb-2`}>{t('showsWhen')}</div>
              <ConditionEditor value={n.when} platforms={platforms} onChange={(w) => set(i, setKey(n, 'when', w))} />
            </div>
          </Item>
        );
      })}
      <Button variant="secondary" size="sm" onClick={() => { onChange([...notices, { id: nextId(notices, 'notice'), style: 'banner', text: {} }]); setOpen(notices.length); }}>{t('add')}</Button>
    </div>
  );
}
