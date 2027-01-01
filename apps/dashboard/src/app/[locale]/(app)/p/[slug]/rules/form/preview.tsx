'use client';
import { Markdown } from '@iauti/platform-editor/markdown';
import { useId, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Picker } from '@/components/picker';
import { canonicalLocale, countryOptions, languageOptions, sourceOptions } from '@/lib/locales';
import { evaluateNotices, evaluateUpdate, parseManifest, pickText, type Facts } from '@iauti/platform';
import { CardBody, Card, Pill, insetClass, panelClass, quietAction } from '@/components/ui';
import { platformName, splitList, type Obj } from '@/lib/manifest-form';
import { Field, Select, TextInput } from './fields';

const REASONS = ['exempt', 'rule', 'below_minimum', 'below_latest', 'up_to_date', 'os_unsupported', 'store_not_ready', 'no_platform', 'no_manifest'] as const;
const isReason = (r: string): r is (typeof REASONS)[number] => (REASONS as readonly string[]).includes(r);

/**
 * The SDKs' own text (spec §6.0), shown when the manifest gives no title and no body. A copy of
 * UPDATE_PROMPT_STRINGS in sdks/react-native/src/update-prompt.tsx (the Swift and Android SDKs ship the same).
 */
type SdkText = { title: Record<'recommended' | 'required' | 'block', string>; body: Record<'recommended' | 'required' | 'block', string>; update: string };
const SDK_TEXT: Record<'en' | 'de' | 'ro' | 'ru', SdkText> = {
  en: {
    title: { recommended: 'Update available', required: 'Update required', block: 'This version no longer works' },
    body: {
      recommended: 'A new version is available with the latest fixes and improvements.',
      required: 'This version is no longer supported. Please update to keep using the app.',
      block: 'This version has stopped working. Please update to continue.',
    },
    update: 'Update',
  },
  de: {
    title: { recommended: 'Update verfügbar', required: 'Update erforderlich', block: 'Diese Version funktioniert nicht mehr' },
    body: {
      recommended: 'Eine neue Version mit den neuesten Korrekturen und Verbesserungen ist verfügbar.',
      required: 'Diese Version wird nicht mehr unterstützt. Bitte aktualisieren Sie, um die App weiter zu nutzen.',
      block: 'Diese Version funktioniert nicht mehr. Bitte aktualisieren Sie, um fortzufahren.',
    },
    update: 'Aktualisieren',
  },
  ro: {
    title: { recommended: 'Actualizare disponibilă', required: 'Actualizare necesară', block: 'Această versiune nu mai funcționează' },
    body: {
      recommended: 'Este disponibilă o versiune nouă, cu cele mai recente corecturi și îmbunătățiri.',
      required: 'Această versiune nu mai este acceptată. Actualizați pentru a folosi în continuare aplicația.',
      block: 'Această versiune nu mai funcționează. Actualizați pentru a continua.',
    },
    update: 'Actualizați',
  },
  ru: {
    title: { recommended: 'Доступно обновление', required: 'Требуется обновление', block: 'Эта версия больше не работает' },
    body: {
      recommended: 'Доступна новая версия с последними исправлениями и улучшениями.',
      required: 'Эта версия больше не поддерживается. Обновите приложение, чтобы продолжить им пользоваться.',
      block: 'Эта версия больше не работает. Обновите приложение, чтобы продолжить.',
    },
    update: 'Обновить',
  },
};
/** The SDK's text in a language (`de-AT` → `de`), English when the SDKs have none. */
export const sdkText = (locale: string): SdkText => {
  const language = locale.split(/[-_]/)[0]?.toLowerCase() ?? '';
  return language in SDK_TEXT ? SDK_TEXT[language as keyof typeof SDK_TEXT] : SDK_TEXT.en;
};
const TONE = { none: 'success', notice: 'info', recommended: 'warn', required: 'danger', block: 'danger' } as const;

/** "What does a user on 0.1.4 in Austria see?", answered by the same code the SDKs run. */
export function Preview({ draft, platforms, locales, versions = {} }: { draft: Obj; platforms: string[]; locales: string[]; versions?: Record<string, string[]> }) {
  const t = useTranslations('Rules.preview');
  const to = useTranslations('Rules.outcomes');
  const ts = useTranslations('Rules.sources');
  const ui = useLocale();
  const listId = useId();
  const countries = useMemo(() => countryOptions(ui), [ui]);
  const languages = useMemo(() => languageOptions(locales, ui), [locales, ui]);
  const sources = useMemo(() => sourceOptions((s) => ts(s)), [ts]);
  const [platform, setPlatform] = useState(platforms[0] ?? 'ios');
  const [version, setVersion] = useState('');
  const [os, setOs] = useState('');
  const [locale, setLocale] = useState(locales[0] ?? 'en');
  const [region, setRegion] = useState('');
  const [source, setSource] = useState('appstore');
  const [facts, setFacts] = useState('');
  const [installId, setInstallId] = useState('preview-install-1');

  const result = useMemo(() => {
    const manifest = parseManifest(draft);
    if (!version.trim()) return null;
    const ctx = {
      platform, version: version.trim(), now: Date.now(), locale, installId, installSource: source,
      ...(os.trim() ? { osVersion: os.trim() } : {}),
      ...(region.trim() ? { region: region.trim().toUpperCase() } : {}),
    };
    const f: Facts = {};
    for (const pair of splitList(facts)) {
      const [k, ...rest] = pair.split('=');
      if (!k) continue;
      const v = rest.join('=');
      f[k] = v === 'true' ? true : v === 'false' ? false : v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
    }
    const update = evaluateUpdate(manifest, ctx, f);
    const notices = evaluateNotices(manifest, ctx, f);
    return { update, text: pickText(update.message, locale), notices: notices.map((n) => ({ id: n.id, style: n.style ?? 'banner', format: n.format, text: pickText(n.text, locale) })) };
  }, [draft, platform, version, os, locale, region, source, facts, installId]);

  const options = [...new Set([...platforms, 'ios', 'android'])];
  const sdk = sdkText(locale);
  const outcome = result?.update.outcome;
  const promptKind = outcome === 'recommended' || outcome === 'required' || outcome === 'block' ? outcome : null;
  return (
    <Card title={t('title')}>
      <CardBody className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('platform')}><Select value={platform} onChange={setPlatform} options={options.map((p) => ({ value: p, label: platformName(p) }))} /></Field>
          <Field label={t('version')}>
            <TextInput mono list={listId} value={version} placeholder={versions[platform]?.[0] ?? '0.1.4'} onChange={setVersion} />
            <datalist id={listId}>{(versions[platform] ?? []).map((v) => <option key={v} value={v} />)}</datalist>
          </Field>
          <Field label={t('os')}><TextInput mono value={os} placeholder="18.2" onChange={setOs} /></Field>
          <Field label={t('source')}><Picker value={source} onChange={setSource} options={sources} /></Field>
          <Field label={t('language')} className="sm:col-span-2">
            <Picker value={locale} onChange={setLocale} options={languages} custom={(t) => canonicalLocale(t)} placeholder={t('searchLanguages')} />
          </Field>
          <Field label={t('country')} className="sm:col-span-2">
            <div className="flex gap-2">
              <Picker className="flex-1" value={region || undefined} onChange={setRegion} options={countries} placeholder={t('anyCountry')} />
              {region ? <button type="button" className={quietAction} onClick={() => setRegion('')}>{t('clear')}</button> : null}
            </div>
          </Field>
        </div>
        <Field label={t('facts')} hint="plan=pro, trial=true"><TextInput mono value={facts} placeholder="plan=pro" onChange={setFacts} /></Field>
        <Field label={t('installId')} hint={t('installIdHint')}><TextInput mono value={installId} onChange={setInstallId} /></Field>

        {!result ? <div className={`${insetClass} px-4 py-5 text-center text-control text-muted`}>{t('typeVersion')}</div> : (
          <div className={`${panelClass} space-y-2.5 p-4`}>
            <div className="flex items-center gap-2">
              <Pill dot tone={TONE[result.update.outcome]}>{to(`${result.update.outcome}.label`)}</Pill>
              <span className="text-control text-body-2">{isReason(result.update.reason) ? t(`reasons.${result.update.reason}`) : result.update.reason}</span>
            </div>
            {result.update.ruleId ? <div className="text-label text-muted">{t.rich('rule', { id: result.update.ruleId, code: (c) => <span className="font-mono">{c}</span> })}</div> : null}
            {result.update.target ? <div className="text-label text-muted">{t.rich('target', { version: result.update.target, code: (c) => <span className="font-mono">{c}</span> })}</div> : null}
            {result.update.outcome !== 'none' ? (
              <div className={`${insetClass} p-4`}>
                {result.update.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- any host the app team uses
                  <img src={result.update.image} alt="" className="mb-3 max-h-[120px] w-full object-contain" />
                ) : null}
                <div className="font-bold text-ink">{result.text?.title ?? <span className="font-normal text-muted">{promptKind ? sdk.title[promptKind] : t('appDefaultTitle')} <span className="text-label">{t('appDefault')}</span></span>}</div>
                <div className="mt-1 text-control text-body-2">{result.text?.body ? <Body source={result.text.body} format={result.update.format} /> : result.text?.title ? null : promptKind ? <span className="text-muted">{sdk.body[promptKind]} <span className="text-label">{t('appDefault')}</span></span> : null}</div>
                <div className="mt-3 inline-block rounded-full bg-ink px-4 py-1.5 text-label font-bold text-on-accent">{result.text?.action ?? sdk.update}</div>
                <div className="mt-2 truncate text-label text-muted">{result.update.url ?? result.update.storeUrl ?? <span className="font-semibold text-danger-fg">{t('noStoreLink', { platform: platformName(platform) })}</span>}</div>
              </div>
            ) : null}
            {result.notices.length ? (
              <div className="space-y-1.5 border-t border-divider pt-2.5">
                <div className="text-label font-semibold text-muted">{t('notices')}</div>
                {result.notices.map((n) => (
                  <div key={n.id} className="rounded-field bg-secondary-soft px-3 py-2 text-control text-ink"><b>{n.text?.title ?? n.id}</b>{n.text?.body ? <Body source={n.text.body} format={n.format} className="mt-0.5" /> : null}</div>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

/** Formatted text renders as Markdown; plain text shows as typed, the way a native alert would. */
function Body({ source, format, className = '' }: { source: string; format?: string; className?: string }) {
  if (format === 'markdown') return <Markdown source={source} className={className} />;
  return <div className={`whitespace-pre-line ${className}`}>{source}</div>;
}
