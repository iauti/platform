'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Button, ButtonLink, Card, CardBody, ErrorNote, Notice } from '@/components/ui';
import { emptyInput, normalize, validate, type Errors, type NewAppInput } from '@/lib/new-app';
import { slugify, type FindResult, type StoreApp } from '@/lib/stores';
import { initialSdk } from '@/lib/snippets';
import { createApp, findApps, findOnPlay, type CreateResult, type SlugCheck } from './actions';
import { ConfirmStep } from './confirm-step';
import { DefaultsStep } from './defaults-step';
import { DoneStep } from './done-step';
import { COUNTRIES, FindStep } from './find-step';

export type Step = 'find' | 'confirm' | 'defaults' | 'done';
const STEPS: { id: Step; label: string }[] = [
  { id: 'find', label: 'Find' },
  { id: 'confirm', label: 'Confirm' },
  { id: 'defaults', label: 'Defaults' },
  { id: 'done', label: 'Done' },
];

/** Fields from a store listing (and its twin on the other store, when there is one). */
export function inputFrom(app: StoreApp, twin?: StoreApp): NewAppInput {
  const base = emptyInput();
  const ios = app.platform === 'ios' ? app : twin?.platform === 'ios' ? twin : undefined;
  const android = app.platform === 'android' ? app : twin?.platform === 'android' ? twin : undefined;
  return {
    ...base,
    name: app.name,
    slug: slugify(app.name),
    ios: ios
      ? { enabled: true, bundleId: ios.bundleId, storeId: ios.storeId ?? '', storeUrl: ios.storeUrl, version: ios.version ?? '', minOs: ios.minimumOs ?? '' }
      : { ...base.ios, bundleId: app.bundleId },
    android: android
      ? { enabled: true, packageName: android.bundleId, storeUrl: android.storeUrl, version: android.version ?? '' }
      : { ...base.android, packageName: app.bundleId },
  };
}

interface Props {
  apiHost: string;
  first: boolean;
  initialStep?: Step;
  initialValue?: NewAppInput;
  initialCreated?: Extract<CreateResult, { ok: true }>;
  /** The plan allows no more apps: shown instead of the steps, except on Done (the app just made). */
  blocked?: { message: string; plansHref?: string };
}

export function AddAppWizard({ apiHost, first, initialStep = 'find', initialValue, initialCreated, blocked }: Props) {
  const [step, setStep] = useState<Step>(initialStep);
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('us');
  const [result, setResult] = useState<FindResult | null>(null);
  const [value, setValue] = useState<NewAppInput>(initialValue ?? emptyInput());
  const [sources, setSources] = useState<{ ios?: StoreApp; android?: StoreApp }>({});
  const [playChecking, setPlayChecking] = useState(false);
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugState, setSlugState] = useState<SlugCheck | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(initialCreated ?? null);
  const [creating, startCreate] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const pickToken = useRef(0);

  // The App Store country follows the browser's region when we list it.
  useEffect(() => {
    const region = navigator.language.split('-')[1]?.toLowerCase();
    if (region && COUNTRIES.some(([c]) => c === region)) setCountry(region);
  }, []);

  const go = (next: Step) => {
    setStep(next);
    setError(null);
    // Move focus to the new step's heading so keyboard and screen-reader users land there.
    requestAnimationFrame(() => heading.current?.focus());
  };

  const pick = (app: StoreApp, all: StoreApp[]) => {
    const twin = all.find((a) => a.platform !== app.platform && a.bundleId === app.bundleId);
    setValue(inputFrom(app, twin));
    setSources({ [app.platform]: app, ...(twin ? { [twin.platform]: twin } : {}) });
    setSlugEdited(false);
    setErrors({});
    go('confirm');
    if (twin) return;
    // Look for the same id on the other store: Play by package, the App Store by bundle id.
    const token = ++pickToken.current;
    setPlayChecking(app.platform === 'ios');
    const other = app.platform === 'ios'
      ? findOnPlay(app.bundleId)
      : findApps(app.bundleId, country).then((r) => (r.ok ? r.apps.find((a) => a.platform === 'ios') ?? null : null));
    other
      .then((found) => {
        if (!found || token !== pickToken.current) return;
        setSources((s) => ({ ...s, [found.platform]: found }));
        setValue((v) => {
          const merged = inputFrom(app, found);
          return { ...v, ios: v.ios.enabled ? v.ios : merged.ios, android: v.android.enabled ? v.android : merged.android };
        });
      })
      .catch(() => {})
      .finally(() => { if (token === pickToken.current) setPlayChecking(false); });
  };

  const skip = () => {
    pickToken.current++;
    setPlayChecking(false);
    setValue({ ...emptyInput(), ios: { ...emptyInput().ios, enabled: true }, android: { ...emptyInput().android, enabled: true } });
    setSources({});
    setSlugEdited(false);
    setErrors({});
    go('confirm');
  };

  const toDefaults = () => {
    const e = validate(normalize(value));
    setErrors(e);
    if (Object.keys(e).length) { setError('Fix the highlighted fields.'); return; }
    if (slugState?.slug === value.slug && slugState.available === false) { setErrors({ slug: 'Taken: pick another.' }); setError('That slug is taken.'); return; }
    go('defaults');
  };

  const create = () =>
    startCreate(async () => {
      let r: CreateResult;
      try {
        r = await createApp(value);
      } catch {
        r = { ok: false, error: 'The server did not answer. Nothing was created; try again.' };
      }
      if (r.ok) {
        setCreated(r);
        go('done');
      } else {
        setError(r.error);
        if (r.errors) {
          setErrors(r.errors);
          go('confirm');
          setError(r.error);
        }
      }
    });

  // Creating the last app the plan allows refreshes this page with the limit reached: the wizard
  // stays on Done (key and snippets) instead of turning into the limit notice.
  if (blocked && !(step === 'done' && created)) {
    return (
      <Card title="Add an app">
        <CardBody className="space-y-4">
          <Notice tone="warn">{blocked.message}</Notice>
          {blocked.plansHref ? <ButtonLink href={blocked.plansHref} variant="primary">See plans</ButtonLink> : null}
        </CardBody>
      </Card>
    );
  }

  const index = STEPS.findIndex((s) => s.id === step);
  const titles: Record<Step, string> = {
    find: first ? 'Add your first app' : 'Add an app',
    confirm: 'Check the details',
    defaults: 'Starting settings',
    done: 'Connect your app',
  };
  const descriptions: Record<Step, string> = {
    find: 'Find it in the App Store or on Google Play to fill in the details, or enter them yourself.',
    confirm: 'One project per app, for all its platforms. Turn off a platform you do not ship on.',
    defaults: 'What the first manifest says. Nothing here blocks anyone.',
    done: 'Paste the key into your app.',
  };

  return (
    <div>
      <ol className="mb-9 flex flex-wrap justify-center gap-2.5" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li
            key={s.id}
            aria-current={s.id === step ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-full border py-2 pr-4 pl-2 text-control ${i === index ? 'border-accent bg-accent font-bold text-on-accent' : i < index ? 'border-line bg-surface font-semibold text-accent-text' : 'border-line bg-surface font-semibold text-muted'}`}
          >
            <span className={`flex size-[22px] items-center justify-center rounded-full text-meta font-bold ${i === index ? 'bg-on-accent/20' : i < index ? 'bg-accent-soft' : 'bg-track'}`}>
              {i < index ? '✓' : i + 1}
            </span>
            {s.label}
          </li>
        ))}
      </ol>

      <div className="mb-6 flex flex-col gap-2 text-center">
        <h1 ref={heading} tabIndex={-1} className="text-[34px] leading-tight font-extrabold tracking-title text-ink outline-none">{titles[step]}</h1>
        <p className="text-body text-muted">{descriptions[step]}</p>
      </div>

      {error ? <div className="mb-4"><ErrorNote>{error}</ErrorNote></div> : null}

      {step === 'find' ? (
        <FindStep query={query} country={country} result={result} onQuery={setQuery} onCountry={setCountry} onResult={setResult} onPick={pick} onSkip={skip} />
      ) : null}

      {step === 'confirm' ? (
        <form onSubmit={(e) => { e.preventDefault(); toDefaults(); }} noValidate>
          <Card><CardBody>
          <ConfirmStep
            value={value}
            onChange={setValue}
            errors={errors}
            sources={sources}
            playChecking={playChecking}
            slugEdited={slugEdited}
            onSlugEdited={() => setSlugEdited(true)}
            slugState={slugState}
            onSlugState={setSlugState}
          />
          </CardBody></Card>
          <div className="mt-6 flex flex-wrap justify-between gap-2">
            <Button variant="secondary" onClick={() => go('find')}>Back</Button>
            <Button type="submit" size="lg">Continue</Button>
          </div>
        </form>
      ) : null}

      {step === 'defaults' ? (
        <form onSubmit={(e) => { e.preventDefault(); create(); }}>
          <Card><CardBody><DefaultsStep value={value} onChange={setValue} /></CardBody></Card>
          <div className="mt-6 flex flex-wrap justify-between gap-2">
            <Button variant="secondary" onClick={() => go('confirm')} disabled={creating}>Back</Button>
            <Button type="submit" size="lg" disabled={creating}>{creating ? 'Creating…' : `Create ${value.name.trim() || 'project'}`}</Button>
          </div>
        </form>
      ) : null}

      {step === 'done' && created ? (
        <Card><CardBody><DoneStep
          slug={created.slug}
          name={created.name}
          publicKey={created.publicKey}
          apiHost={apiHost}
          {...(value.ios.enabled && value.ios.bundleId.trim() ? { iosBundleId: value.ios.bundleId.trim() } : {})}
          initial={initialSdk([...(value.ios.enabled ? ['ios'] : []), ...(value.android.enabled ? ['android'] : [])])}
        /></CardBody></Card>
      ) : null}
    </div>
  );
}
