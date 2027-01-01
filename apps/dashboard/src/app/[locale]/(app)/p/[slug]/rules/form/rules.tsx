'use client';
import { useState } from 'react';
import { Button, Pill, eyebrow, panelClass } from '@/components/ui';
import { describeWhen, isObj, OUTCOME_HELP, setKey, VERSION_RE, type Obj } from '@/lib/manifest-form';
import { ConditionEditor } from './condition-editor';
import { Field, ImageField, ItemActions, LocalizedFields, move, Select, TextInput, Toggle } from './fields';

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
  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, r: Obj) => onChange(rules.map((x, j) => (j === i ? r : x)));
  return (
    <div className="space-y-3">
      <p className="text-control text-muted">
        Exceptions to the platform versions, checked top to bottom: the <b>first rule that matches</b> a user decides. Use them to kill a broken build,
        roll an update prompt out to a share of users, or target a country or plan. Users below a platform&apos;s minimum still must update.
      </p>
      {rules.map((r, i) => {
        const outcome = String(r.outcome ?? 'recommended');
        const who = describeWhen(r.when);
        return (
          <Item
            key={i}
            open={open === i}
            onToggle={() => setOpen(open === i ? null : i)}
            summary={
              <>
                <span className="w-5 shrink-0 text-label text-muted tabular-nums">{i + 1}.</span>
                <Pill dot tone={OUTCOME_TONE[outcome as keyof typeof OUTCOME_TONE] ?? 'neutral'}>{outcome}</Pill>
                <span className="font-mono text-label text-muted">{String(r.id ?? '')}</span>
                <span className="min-w-0 basis-full truncate text-control font-medium text-ink sm:basis-auto">{who ? `when ${who}` : <span className="text-warn-fg">everyone</span>}</span>
                {r.target ? <span className="shrink-0 font-mono text-label text-muted">→ {String(r.target)}</span> : null}
              </>
            }
            actions={<ItemActions index={i} count={rules.length} onMove={(to) => { onChange(move(rules, i, to)); setOpen(to); }} onRemove={() => { onChange(rules.filter((_, j) => j !== i)); setOpen(null); }} />}
          >
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Id" hint="Stable name; also seeds the rollout, so renaming reshuffles who is in it.">
                <TextInput mono value={r.id as string} onChange={(v) => set(i, { ...r, id: v })} />
              </Field>
              <Field label="Outcome" hint={OUTCOME_HELP[outcome]}>
                <Select value={outcome} onChange={(v) => set(i, { ...r, outcome: v })} options={Object.keys(OUTCOME_HELP).map((k) => ({ value: k, label: k }))} />
              </Field>
              <Field label="Update to (target)" hint="Defaults to the platform's latest.">
                <TextInput mono invalid={typeof r.target === 'string' && r.target !== '' && !VERSION_RE.test(r.target)} value={r.target as string} placeholder="0.2.0" onChange={(v) => set(i, setKey(r, 'target', v))} />
              </Field>
            </div>
            <div>
              <div className={`${eyebrow} mb-2`}>Applies when</div>
              <ConditionEditor value={r.when} platforms={platforms} versions={versions} onChange={(w) => set(i, setKey(r, 'when', w))} />
            </div>
            <Field label="Link (optional)" hint="Opens instead of the store link, e.g. release notes or a TestFlight invite.">
              <TextInput mono value={r.url as string} placeholder="https://…" onChange={(v) => set(i, setKey(r, 'url', v))} />
            </Field>
            <div>
              <div className={`${eyebrow} mb-2`}>Message (optional; otherwise the platform&apos;s)</div>
              <LocalizedFields value={r.message} locale={locale} onChange={(t) => set(i, setKey(r, 'message', t))} format={r.format} onFormat={(f) => set(i, setKey(r, 'format', f === 'plain' ? undefined : f))} />
            </div>
            <ImageField value={r.image} onChange={(v) => set(i, setKey(r, 'image', v))} hint="Shown above the title instead of the platform's image." />
          </Item>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => { onChange([...rules, { id: nextId(rules, 'rule'), outcome: 'recommended', when: { version: { lt: '' } } }]); setOpen(rules.length); }}>+ Rule</Button>
        <Button variant="secondary" size="sm" onClick={() => { onChange([...rules, { id: nextId(rules, 'kill'), outcome: 'block', when: { version: { eq: '' } } }]); setOpen(rules.length); }}>+ Kill a broken version</Button>
        <Button variant="secondary" size="sm" onClick={() => { onChange([...rules, { id: nextId(rules, 'rollout'), outcome: 'recommended', when: { version: { lt: '' }, rollout: 10 } }]); setOpen(rules.length); }}>+ Staged update prompt</Button>
      </div>
    </div>
  );
}

export function NoticesSection({ notices, onChange, locale, platforms }: { notices: Obj[]; onChange: (n: Obj[]) => void; locale: string; platforms: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, n: Obj) => onChange(notices.map((x, j) => (j === i ? n : x)));
  return (
    <div className="space-y-3">
      <p className="text-control text-muted">Messages shown inside the app without asking to update: maintenance, an outage, a new feature. Every matching notice shows; users can dismiss them unless you say otherwise.</p>
      {notices.map((n, i) => {
        const t = isObj(n.text) ? (n.text as Record<string, { title?: string }>) : {};
        const title = t[locale]?.title ?? t.en?.title ?? Object.values(t)[0]?.title ?? '';
        const who = describeWhen(n.when);
        return (
          <Item
            key={i}
            open={open === i}
            onToggle={() => setOpen(open === i ? null : i)}
            summary={
              <>
                <Pill tone="info">{String(n.style ?? 'banner')}</Pill>
                <span className="truncate text-control font-semibold text-ink">{title || <span className="font-normal text-muted">No title</span>}</span>
                <span className="truncate text-label text-muted">{who ? `when ${who}` : 'everyone'}</span>
              </>
            }
            actions={<ItemActions index={i} count={notices.length} onMove={(to) => { onChange(move(notices, i, to)); setOpen(to); }} onRemove={() => { onChange(notices.filter((_, j) => j !== i)); setOpen(null); }} />}
          >
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Id" hint="Dismissals are remembered per id: a new id shows again.">
                <TextInput mono value={n.id as string} onChange={(v) => set(i, { ...n, id: v })} />
              </Field>
              <Field label="Style">
                <Select value={(n.style as string) ?? 'banner'} onChange={(v) => set(i, { ...n, style: v })} options={[{ value: 'banner', label: 'Banner (inline)' }, { value: 'sheet', label: 'Sheet (covers the screen)' }]} />
              </Field>
              <div className="pt-6">
                <Toggle checked={n.dismissible !== false} onChange={(v) => set(i, v ? setKey(n, 'dismissible', undefined) : { ...n, dismissible: false })} label="Users can dismiss it" />
              </div>
            </div>
            <LocalizedFields value={n.text} locale={locale} onChange={(t) => set(i, { ...n, text: t ?? {} })} labels={{ action: 'Button (with a link)' }} format={n.format} onFormat={(f) => set(i, setKey(n, 'format', f === 'plain' ? undefined : f))} />
            <Field label="Link (optional)">
              <TextInput mono value={n.url as string} placeholder="https://status.example.com" onChange={(v) => set(i, setKey(n, 'url', v))} />
            </Field>
            <div>
              <div className={`${eyebrow} mb-2`}>Shows when</div>
              <ConditionEditor value={n.when} platforms={platforms} onChange={(w) => set(i, setKey(n, 'when', w))} />
            </div>
          </Item>
        );
      })}
      <Button variant="secondary" size="sm" onClick={() => { onChange([...notices, { id: nextId(notices, 'notice'), style: 'banner', text: {} }]); setOpen(notices.length); }}>+ Notice</Button>
    </div>
  );
}
