'use client';
import { Button, Card, CardBody, checkbox, eyebrow, panelClass } from '@/components/ui';
import { isObj, setKey, type Obj } from '@/lib/manifest-form';
import { ConditionEditor } from './condition-editor';
import { Field, ItemActions, move, NumberInput, Select, TextInput, Toggle } from './fields';

const KINDS = ['bug', 'idea', 'question', 'praise'] as const;

export function FeedbackSection({ value, onChange, platforms }: { value: Obj; onChange: (v: Obj) => void; platforms: string[] }) {
  const set = (k: string, v: unknown) => onChange(setKey(value, k, v));
  const kinds = Array.isArray(value.kinds) ? value.kinds.map(String) : [...KINDS];
  return (
    <Card title="Feedback">
      <CardBody className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <Toggle checked={value.enabled !== false} onChange={(v) => set('enabled', v ? undefined : false)} label="Feedback is on" hint="Turn off to hide every feedback entry point at once." />
          <Toggle checked={value.shake === true} onChange={(v) => set('shake', v || undefined)} label="Shake to report" />
          <Toggle checked={value.onError === true} onChange={(v) => set('onError', v || undefined)} label="Ask after an error" hint="After a crash or caught error, the app offers the form with the error linked (its type and Sentry event, never the message). At most once every 5 minutes." />
          <Toggle checked={value.screenshot !== false} onChange={(v) => set('screenshot', v ? undefined : false)} label="Offer to attach a screenshot" />
        </div>
        <div className="space-y-3">
          <Field label="Email field">
            <Select value={(value.email as string) ?? 'optional'} onChange={(v) => set('email', v === 'optional' ? undefined : v)} options={[{ value: 'optional', label: 'Optional' }, { value: 'required', label: 'Required' }, { value: 'hidden', label: 'Hidden' }]} />
          </Field>
          <Field label="Kinds people can pick">
            <div className="flex flex-wrap gap-3 pt-1">
              {KINDS.map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 text-control font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={kinds.includes(k)}
                    onChange={(e) => {
                      const next = e.target.checked ? KINDS.filter((x) => x === k || kinds.includes(x)) : kinds.filter((x) => x !== k);
                      set('kinds', next.length === KINDS.length ? undefined : next);
                    }}
                    className={checkbox}
                  />
                  {k}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Longest message (characters)">
            <NumberInput value={value.maxLength as number} placeholder="4000" min={1} onChange={(v) => set('maxLength', v)} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <div className={`${eyebrow} mb-2`}>Only for (optional)</div>
          <ConditionEditor value={value.when} platforms={platforms} onChange={(w) => set('when', w)} />
        </div>
      </CardBody>
    </Card>
  );
}

export function ReviewSection({ value, onChange, platforms }: { value: Obj; onChange: (v: Obj) => void; platforms: string[] }) {
  const set = (k: string, v: unknown) => onChange(setKey(value, k, v));
  const moments = (Array.isArray(value.moments) ? value.moments : []).filter(isObj);
  const setMoment = (i: number, m: Obj) => set('moments', moments.map((x, j) => (j === i ? m : x)));
  return (
    <Card title="Store review prompt">
      <CardBody className="space-y-5">
        <p className="text-control text-muted">
          The app calls <code className="font-mono">review.moment(&apos;id&apos;)</code> after something went well. The store&apos;s rating prompt shows only when that moment&apos;s
          conditions and the limits below allow it. Pick moments by what the user did, never by asking how they feel first (store policy).
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="pt-6"><Toggle checked={value.enabled !== false} onChange={(v) => set('enabled', v ? undefined : false)} label="Review prompts are on" /></div>
          <Field label="Days between prompts"><NumberInput value={value.cooldownDays as number} placeholder="120" min={0} onChange={(v) => set('cooldownDays', v)} /></Field>
          <Field label="At most per year"><NumberInput value={value.maxPerYear as number} placeholder="3" min={0} onChange={(v) => set('maxPerYear', v)} /></Field>
        </div>
        {moments.map((m, i) => (
          <div key={i} className={`${panelClass} space-y-4 p-4`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-control font-bold text-ink">{String(m.id || 'new moment')}</span>
              <ItemActions index={i} count={moments.length} onMove={(to) => set('moments', move(moments, i, to))} onRemove={() => set('moments', moments.filter((_, j) => j !== i))} />
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <Field label="Moment id (as in the app)"><TextInput mono value={m.id as string} placeholder="export_done" onChange={(v) => setMoment(i, { ...m, id: v })} /></Field>
              <Field label="After sessions"><NumberInput value={m.minSessions as number} placeholder="0" min={0} onChange={(v) => setMoment(i, setKey(m, 'minSessions', v))} /></Field>
              <Field label="Days since install"><NumberInput value={m.minDaysSinceInstall as number} placeholder="0" min={0} onChange={(v) => setMoment(i, setKey(m, 'minDaysSinceInstall', v))} /></Field>
              <div className="pt-6"><Toggle checked={m.oncePerVersion !== false} onChange={(v) => setMoment(i, v ? setKey(m, 'oncePerVersion', undefined) : { ...m, oncePerVersion: false })} label="Once per version" /></div>
            </div>
            <ConditionEditor value={m.when} platforms={platforms} onChange={(w) => setMoment(i, setKey(m, 'when', w))} />
          </div>
        ))}
        <Button variant="secondary" size="sm" onClick={() => set('moments', [...moments, { id: '', minSessions: 3, minDaysSinceInstall: 2 }])}>+ Moment</Button>
      </CardBody>
    </Card>
  );
}
