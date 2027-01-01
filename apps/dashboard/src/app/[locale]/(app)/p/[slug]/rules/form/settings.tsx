'use client';
import { useTranslations } from 'next-intl';
import { Button, Card, CardBody, checkbox, eyebrow, panelClass } from '@/components/ui';
import { FEEDBACK_TRIGGERS, isObj, readTrigger, setKey, setTrigger, type FeedbackTriggerKey, type Obj } from '@/lib/manifest-form';
import { ConditionEditor } from './condition-editor';
import { Field, ItemActions, move, NumberInput, Select, TextInput, Toggle } from './fields';

const KINDS = ['bug', 'idea', 'question', 'praise'] as const;

/** One trigger: what it does, whether the screen is attached, the kind to start on, the user's switch. */
function TriggerEditor({ value, trigger, onChange, screenshots }: { value: Obj; trigger: FeedbackTriggerKey; onChange: (v: Obj) => void; screenshots: boolean }) {
  const tr = useTranslations('Rules.feedback');
  const t = readTrigger(value, trigger);
  const set = (patch: Partial<typeof t>) => onChange(setTrigger(value, trigger, { ...t, ...patch }));
  return (
    <div className={`${panelClass} space-y-3 p-4`}>
      <div>
        <div className="text-control font-bold text-ink">{tr(`triggers.${trigger}.label`)}</div>
        <div className="text-control text-muted">{tr(`triggers.${trigger}.hint`)}</div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={tr('then')}>
          <Select
            value={t.action}
            onChange={(action) => set({ action })}
            options={[
              { value: 'off', label: tr('actionOff') },
              { value: 'ask', label: tr('actionAsk') },
              { value: 'form', label: tr('actionForm') },
            ]}
          />
        </Field>
        {t.action !== 'off' ? (
          <>
            <Field label={tr('screenshotLabel')} hint={screenshots ? undefined : tr('screenshotsOff')}>
              <Select
                value={t.screenshot}
                onChange={(screenshot) => set({ screenshot })}
                options={[
                  { value: 'attach', label: tr('screenshotAttach') },
                  { value: 'offer', label: tr('screenshotOffer') },
                  { value: 'off', label: tr('screenshotNone') },
                ]}
              />
            </Field>
            <Field label={tr('startsOn')}>
              <Select
                value={t.kind ?? ''}
                onChange={(kind) => set({ kind: kind || undefined })}
                options={[{ value: '', label: tr('firstKind') }, ...KINDS.map((k) => ({ value: k, label: tr(`kind.${k}`) }))]}
              />
            </Field>
          </>
        ) : null}
      </div>
      {t.action !== 'off' ? (
        <Toggle checked={t.userCanDisable} onChange={(userCanDisable) => set({ userCanDisable })} label={tr(`triggers.${trigger}.switch`)} hint={tr('switchHint')} />
      ) : null}
    </div>
  );
}

export function FeedbackSection({ value, onChange, platforms }: { value: Obj; onChange: (v: Obj) => void; platforms: string[] }) {
  const t = useTranslations('Rules.feedback');
  const set = (k: string, v: unknown) => onChange(setKey(value, k, v));
  const kinds = Array.isArray(value.kinds) ? value.kinds.map(String) : [...KINDS];
  return (
    <Card title={t('title')}>
      <CardBody className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <Toggle checked={value.enabled !== false} onChange={(v) => set('enabled', v ? undefined : false)} label={t('enabled')} hint={t('enabledHint')} />
          <Toggle checked={value.screenshot !== false} onChange={(v) => set('screenshot', v ? undefined : false)} label={t('screenshot')} />
        </div>
        <div className="space-y-3">
          <Field label={t('email')}>
            <Select value={(value.email as string) ?? 'optional'} onChange={(v) => set('email', v === 'optional' ? undefined : v)} options={[{ value: 'optional', label: t('emailOptional') }, { value: 'required', label: t('emailRequired') }, { value: 'hidden', label: t('emailHidden') }]} />
          </Field>
          <Field label={t('kinds')}>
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
                  {t(`kind.${k}`)}
                </label>
              ))}
            </div>
          </Field>
          <Field label={t('maxLength')}>
            <NumberInput value={value.maxLength as number} placeholder="4000" min={1} onChange={(v) => set('maxLength', v)} />
          </Field>
        </div>
        <div className="space-y-3 md:col-span-2">
          <div className={eyebrow}>{t('ways')}</div>
          {FEEDBACK_TRIGGERS.map((t) => (
            <TriggerEditor key={t} value={value} trigger={t} onChange={onChange} screenshots={value.screenshot !== false} />
          ))}
        </div>
        <div className="md:col-span-2">
          <div className={`${eyebrow} mb-2`}>{t('onlyFor')}</div>
          <ConditionEditor value={value.when} platforms={platforms} onChange={(w) => set('when', w)} />
        </div>
      </CardBody>
    </Card>
  );
}

export function ReviewSection({ value, onChange, platforms }: { value: Obj; onChange: (v: Obj) => void; platforms: string[] }) {
  const t = useTranslations('Rules.review');
  const set = (k: string, v: unknown) => onChange(setKey(value, k, v));
  const moments = (Array.isArray(value.moments) ? value.moments : []).filter(isObj);
  const setMoment = (i: number, m: Obj) => set('moments', moments.map((x, j) => (j === i ? m : x)));
  return (
    <Card title={t('title')}>
      <CardBody className="space-y-5">
        <p className="text-control text-muted">{t.rich('intro', { code: (c) => <code className="font-mono">{c}</code> })}</p>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="pt-6"><Toggle checked={value.enabled !== false} onChange={(v) => set('enabled', v ? undefined : false)} label={t('enabled')} /></div>
          <Field label={t('cooldown')}><NumberInput value={value.cooldownDays as number} placeholder="120" min={0} onChange={(v) => set('cooldownDays', v)} /></Field>
          <Field label={t('maxPerYear')}><NumberInput value={value.maxPerYear as number} placeholder="3" min={0} onChange={(v) => set('maxPerYear', v)} /></Field>
        </div>
        {moments.map((m, i) => (
          <div key={i} className={`${panelClass} space-y-4 p-4`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-control font-bold text-ink">{m.id ? String(m.id) : t('newMoment')}</span>
              <ItemActions index={i} count={moments.length} onMove={(to) => set('moments', move(moments, i, to))} onRemove={() => set('moments', moments.filter((_, j) => j !== i))} />
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <Field label={t('momentId')}><TextInput mono value={m.id as string} placeholder="export_done" onChange={(v) => setMoment(i, { ...m, id: v })} /></Field>
              <Field label={t('minSessions')}><NumberInput value={m.minSessions as number} placeholder="0" min={0} onChange={(v) => setMoment(i, setKey(m, 'minSessions', v))} /></Field>
              <Field label={t('minDays')}><NumberInput value={m.minDaysSinceInstall as number} placeholder="0" min={0} onChange={(v) => setMoment(i, setKey(m, 'minDaysSinceInstall', v))} /></Field>
              <div className="pt-6"><Toggle checked={m.oncePerVersion !== false} onChange={(v) => setMoment(i, v ? setKey(m, 'oncePerVersion', undefined) : { ...m, oncePerVersion: false })} label={t('oncePerVersion')} /></div>
            </div>
            <ConditionEditor value={m.when} platforms={platforms} onChange={(w) => setMoment(i, setKey(m, 'when', w))} />
          </div>
        ))}
        <Button variant="secondary" size="sm" onClick={() => set('moments', [...moments, { id: '', minSessions: 3, minDaysSinceInstall: 2 }])}>{t('add')}</Button>
      </CardBody>
    </Card>
  );
}
