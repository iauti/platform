'use client';
import { Markdown } from '@iauti/platform-editor/markdown';
import { useId, useMemo, useState } from 'react';
import { Picker } from '@/components/picker';
import { canonicalLocale, countryOptions, languageOptions, sourceOptions } from '@/lib/locales';
import { evaluateNotices, evaluateUpdate, parseManifest, pickText, type Facts } from '@iauti/platform';
import { CardBody, Card, Pill, insetClass, panelClass, quietAction } from '@/components/ui';
import { platformName, splitList, type Obj } from '@/lib/manifest-form';
import { Field, Select, TextInput } from './fields';

const REASON: Record<string, string> = {
  exempt: 'This version is exempt.',
  rule: 'A rule matched.',
  below_minimum: 'Below the platform minimum.',
  below_latest: 'Below the platform latest.',
  up_to_date: 'Up to date.',
  os_unsupported: 'Their OS is too old for the target, so no prompt.',
  store_not_ready: 'The store does not serve the target yet.',
  no_platform: 'No entry for this platform and no rule matched.',
  no_manifest: 'The manifest could not be read.',
};
/** The SDKs' own English text (spec §6.0), shown when the manifest gives no title and no body. */
const DEFAULT_TITLE: Record<string, string> = { recommended: 'Update available', required: 'Update required', block: 'This version no longer works' };
const DEFAULT_BODY: Record<string, string> = {
  recommended: 'A new version is available with the latest fixes and improvements.',
  required: 'This version is no longer supported. Please update to keep using the app.',
  block: 'This version has stopped working. Please update to continue.',
};
const TONE = { none: 'success', notice: 'info', recommended: 'warn', required: 'danger', block: 'danger' } as const;

/** "What does a user on 0.1.4 in Austria see?", answered by the same code the SDKs run. */
export function Preview({ draft, platforms, locales, versions = {} }: { draft: Obj; platforms: string[]; locales: string[]; versions?: Record<string, string[]> }) {
  const listId = useId();
  const countries = useMemo(() => countryOptions(), []);
  const languages = useMemo(() => languageOptions(locales), [locales]);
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
  return (
    <Card title="Try it: what does this user see?">
      <CardBody className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Platform"><Select value={platform} onChange={setPlatform} options={options.map((p) => ({ value: p, label: platformName(p) }))} /></Field>
          <Field label="App version">
            <TextInput mono list={listId} value={version} placeholder={versions[platform]?.[0] ?? '0.1.4'} onChange={setVersion} />
            <datalist id={listId}>{(versions[platform] ?? []).map((v) => <option key={v} value={v} />)}</datalist>
          </Field>
          <Field label="OS version"><TextInput mono value={os} placeholder="18.2" onChange={setOs} /></Field>
          <Field label="Installed from"><Picker value={source} onChange={setSource} options={sourceOptions()} /></Field>
          <Field label="Language" className="sm:col-span-2">
            <Picker value={locale} onChange={setLocale} options={languages} custom={(t) => canonicalLocale(t)} placeholder="Search languages…" />
          </Field>
          <Field label="Country" className="sm:col-span-2">
            <div className="flex gap-2">
              <Picker className="flex-1" value={region || undefined} onChange={setRegion} options={countries} placeholder="Any country" />
              {region ? <button type="button" className={quietAction} onClick={() => setRegion('')}>Clear</button> : null}
            </div>
          </Field>
        </div>
        <Field label="Facts" hint="plan=pro, trial=true"><TextInput mono value={facts} placeholder="plan=pro" onChange={setFacts} /></Field>
        <Field label="Install id" hint="Rollouts pick installs by this id; change it to try another user."><TextInput mono value={installId} onChange={setInstallId} /></Field>

        {!result ? <div className={`${insetClass} px-4 py-5 text-center text-control text-muted`}>Type an app version to see the result.</div> : (
          <div className={`${panelClass} space-y-2.5 p-4`}>
            <div className="flex items-center gap-2">
              <Pill dot tone={TONE[result.update.outcome]}>{result.update.outcome}</Pill>
              <span className="text-control text-body-2">{REASON[result.update.reason] ?? result.update.reason}</span>
            </div>
            {result.update.ruleId ? <div className="text-label text-muted">Rule <span className="font-mono">{result.update.ruleId}</span></div> : null}
            {result.update.target ? <div className="text-label text-muted">Update to <span className="font-mono">{result.update.target}</span></div> : null}
            {result.update.outcome !== 'none' ? (
              <div className={`${insetClass} p-4`}>
                {result.update.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- any host the app team uses
                  <img src={result.update.image} alt="" className="mb-3 max-h-[120px] w-full object-contain" />
                ) : null}
                <div className="font-bold text-ink">{result.text?.title ?? <span className="font-normal text-muted">{DEFAULT_TITLE[result.update.outcome] ?? 'App\u2019s default title'} <span className="text-label">(app default)</span></span>}</div>
                <div className="mt-1 text-control text-body-2">{result.text?.body ? <Body source={result.text.body} format={result.update.format} /> : result.text?.title ? null : <span className="text-muted">{DEFAULT_BODY[result.update.outcome]} <span className="text-label">(app default, in the user&apos;s language)</span></span>}</div>
                <div className="mt-3 inline-block rounded-full bg-ink px-4 py-1.5 text-label font-bold text-on-accent">{result.text?.action ?? 'Update'}</div>
                <div className="mt-2 truncate text-label text-muted">{result.update.url ?? result.update.storeUrl ?? <span className="font-semibold text-danger-fg">No store link for {platformName(platform)}: the button has nowhere to go</span>}</div>
              </div>
            ) : null}
            {result.notices.length ? (
              <div className="space-y-1.5 border-t border-divider pt-2.5">
                <div className="text-label font-semibold text-muted">Notices</div>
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
