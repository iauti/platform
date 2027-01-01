import { PLANS, type PlanId } from '@iauti/platform-billing';
import { getTranslations } from 'next-intl/server';
import { LanguageSwitcher } from '@/components/language-switch-server';
import { LegalLinks } from '@/components/legal-links';
import { SdkSnippets } from '@/components/ui';
import { highlightSnippets } from '@iauti/platform-ui/highlight';
import { ButtonLink, Card, CardBody, Logo } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { DOCS_URL, FIREBASE_GUIDE_URL, QUICKSTART_URL, REPO_URL, RETENTION_MONTHS, HERO_SNIPPETS, START_TIMEOUT_SECONDS } from '@/lib/landing';
import { foundingLockDate, planPrices } from '@/legal/parts';
import { Examples } from './examples';

const SIGN_UP = '/login';
export const DASHBOARD = '/dashboard';

type Feature = { title: string; problem: string; solution: string };
const FAQ = ['startup', 'oneModule', 'haveFirebase', 'lockIn', 'goesAway', 'data', 'platforms'] as const;

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <span className="text-meta font-bold tracking-[0.12em] text-accent-text uppercase">{children}</span>
);

const Section = ({ id, eyebrow, title, intro, children }: { id?: string; eyebrow: string; title: string; intro?: string; children: React.ReactNode }) => (
  <section id={id} className="mx-auto flex w-full max-w-[1120px] scroll-mt-20 flex-col gap-8 px-6 py-16 sm:px-10 sm:py-20">
    <div className="flex max-w-[680px] flex-col gap-3">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="text-[30px] leading-[1.15] font-extrabold tracking-title text-ink sm:text-[36px]">{title}</h2>
      {intro ? <p className="text-[17px] leading-relaxed text-body-2">{intro}</p> : null}
    </div>
    {children}
  </section>
);

const navLink = 'hidden rounded-full px-3 py-1.5 text-control font-semibold text-body-2 hover:text-ink md:inline';

/**
 * The public landing page in the request's language (`/` English, `/de` German). Copy comes from
 * the `Landing` messages, plan limits from the billing plans, numbers and prices through the
 * locale's formatters. Signed in, every call to action opens the dashboard instead of sign-in.
 */
export async function Landing({ signedIn = false }: { signedIn?: boolean }) {
  const t = await getTranslations('Landing');
  const prices = await planPrices();
  const cta = signedIn ? { href: DASHBOARD, label: t('cta.dashboard') } : { href: SIGN_UP, label: t('cta.start') };

  const planItems = (id: PlanId) => {
    const l = PLANS[id].limits;
    return [
      l.apps === null ? t('pricing.items.unlimitedApps') : t('pricing.items.apps', { count: l.apps }),
      t('pricing.items.installs', { count: l.monthlyActiveInstalls }),
      t('pricing.items.history', { count: l.historyDays }),
      l.screenshots ? t('pricing.items.screenshots') : t('pricing.items.noScreenshots'),
      l.teamMembers ? t('pricing.items.team') : t('pricing.items.ownerOnly'),
      l.cloudPush ? t('pricing.items.cloudPush') : t('pricing.items.ownPush'),
    ];
  };
  const paid = (id: 'indie' | 'pro' | 'studio') => ({ id, name: PLANS[id].name, tagline: t(`pricing.${id}.tagline`), price: prices[id].monthly, priceNote: t('pricing.paidNote', { yearly: prices[id].yearly }) });
  const plans = [
    { id: 'free' as const, name: PLANS.free.name, tagline: t('pricing.free.tagline'), price: prices.free, priceNote: t('pricing.free.note') },
    paid('indie'),
    paid('pro'),
    paid('studio'),
  ];
  const lockUntil = await foundingLockDate();

  const features = t.raw('features.items') as Feature[];
  const backends = t.raw('backends.items') as string[];
  const painSteps = t.raw('pain.steps') as { title: string; body: string }[];

  return (
    <div className="min-h-screen bg-ground">
      <header className="sticky top-0 z-10 border-b border-line bg-ground/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-4 py-3 sm:px-10">
          <Link href="/" aria-label="IAUTI Platform">
            <Logo />
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label={t('nav.main')}>
            <a href="#examples" className={navLink}>{t('nav.examples')}</a>
            <a href="#features" className={navLink}>{t('nav.features')}</a>
            <a href="#pricing" className={navLink}>{t('nav.pricing')}</a>
            <a href={DOCS_URL} className={navLink}>{t('nav.docs')}</a>
            <LanguageSwitcher className="hidden min-[480px]:flex" />
            {signedIn ? null : (
              <span className="hidden min-[560px]:contents">
                <ButtonLink href={SIGN_UP} variant="ghost" size="sm">{t('nav.signIn')}</ButtonLink>
              </span>
            )}
            <ButtonLink href={cta.href} variant="primary" size="sm">{cta.label}</ButtonLink>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-brand-wash">
          <div className="mx-auto grid max-w-[1120px] grid-cols-[minmax(0,1fr)] items-center gap-10 px-6 py-16 sm:px-10 sm:py-24 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-6">
              <Eyebrow>{t('hero.eyebrow')}</Eyebrow>
              <h1 className="text-[38px] leading-[1.08] font-extrabold tracking-display text-ink sm:text-[52px]">
                {t('hero.title')} <span className="bg-brand-text text-clip">{t('hero.titleAccent')}</span>
              </h1>
              <p className="max-w-[560px] text-[18px] leading-relaxed text-body-2">{t('hero.subtitle')}</p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href={cta.href} variant="primary" size="lg">{cta.label}</ButtonLink>
                <ButtonLink href={REPO_URL} variant="secondary" size="lg">{t('cta.sdk')}</ButtonLink>
              </div>
              <p className="text-label text-muted">{t('hero.note')}</p>
              <p className="text-label text-muted">
                {t.rich('hero.guide', {
                  guide: (chunks) => <a href={QUICKSTART_URL} className="font-semibold text-ink underline underline-offset-2">{chunks}</a>,
                })}
              </p>
            </div>
            <SdkSnippets
              variant="hero"
              tabsLabel={t('hero.sdkTabs')}
              snippets={(await highlightSnippets(HERO_SNIPPETS)).map((s) => ({ ...s, codeLabel: t('hero.snippetLabel', { sdk: s.label }) }))}
              codeClassName="text-[13px] leading-[1.6]"
            />
          </div>
        </section>

        <Section id="problem" eyebrow={t('pain.eyebrow')} title={t('pain.title')} intro={t('pain.intro')}>
          <ol className="grid gap-4 md:grid-cols-3">
            {painSteps.map((step, i) => (
              <li key={step.title}>
                <Card as="div" className="h-full">
                  <CardBody className="flex h-full flex-col gap-3">
                    <span className="grid size-8 place-items-center rounded-full bg-danger-bg text-label font-bold text-danger-fg">{i + 1}</span>
                    <h3 className="text-heading font-bold text-ink">{step.title}</h3>
                    <p className="text-body text-body-2">{step.body}</p>
                  </CardBody>
                </Card>
              </li>
            ))}
          </ol>
          <p className="max-w-[720px] text-subtitle font-semibold text-ink">{t('pain.answer')}</p>
        </Section>

        <Section id="video" eyebrow={t('video.eyebrow')} title={t('video.title')}>
          <video
            controls
            playsInline
            preload="none"
            poster="/media/teaser-poster.jpg"
            aria-label={t('video.label')}
            className="aspect-video w-full rounded-card border border-line bg-code-bg shadow-menu"
          >
            <source src="/media/teaser.mp4" type="video/mp4" />
          </video>
          <p className="text-label text-muted">{t('video.note')}</p>
        </Section>

        <Section id="examples" eyebrow={t('examples.eyebrow')} title={t('examples.title')} intro={t('examples.intro')}>
          <Examples />
        </Section>

        <Section id="features" eyebrow={t('features.eyebrow')} title={t('features.title')} intro={t('features.intro')}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <Card key={f.title} as="div">
                <CardBody className="flex h-full flex-col gap-3">
                  <h3 className="text-heading font-bold text-ink">{f.title}</h3>
                  <p className="text-body text-muted">{f.problem}</p>
                  <p className="text-body text-body-2">{f.solution}</p>
                </CardBody>
              </Card>
            ))}
          </div>
        </Section>

        <Section eyebrow={t('backends.eyebrow')} title={t('backends.title')} intro={t('backends.intro')}>
          <ul className="flex flex-wrap gap-2">
            {backends.map((b) => (
              <li key={b} className="rounded-full border border-line bg-surface px-4 py-2 text-control font-semibold text-ink">{b}</li>
            ))}
          </ul>
          <p className="max-w-[680px] text-body text-body-2">{t('backends.body')}</p>
        </Section>

        <Section id="pricing" eyebrow={t('pricing.eyebrow')} title={t('pricing.title')} intro={t('pricing.intro')}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {plans.map((p) => (
              <Card key={p.id} as="div" className={p.id === 'pro' ? 'ring-2 ring-accent' : ''}>
                <CardBody className="flex h-full flex-col gap-5">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-heading font-bold text-ink">{p.name}</h3>
                    <p className="text-body text-muted">{p.tagline}</p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[40px] leading-none font-extrabold tracking-title text-ink">{p.price}</span>
                    <span className="text-label text-muted">{p.priceNote}</span>
                  </div>
                  <ul className="flex flex-col gap-2 text-body text-body-2">
                    {planItems(p.id).map((i) => (
                      <li key={i} className="flex gap-2"><span aria-hidden className="text-accent-text">✓</span>{i}</li>
                    ))}
                  </ul>
                  <ButtonLink href={cta.href} variant={p.id === 'pro' ? 'primary' : 'secondary'} className="mt-auto w-full">
                    {signedIn ? cta.label : p.id !== 'free' ? t('cta.startThenUpgrade') : t('cta.start')}
                  </ButtonLink>
                </CardBody>
              </Card>
            ))}
          </div>
          <p className="text-label text-muted">{t('pricing.installCap')}</p>
          <p className="text-label text-muted">{t('pricing.foundingLock', { date: lockUntil })}</p>
          <p className="text-label text-muted">
            {t.rich('pricing.withdrawal', {
              terms: (chunks) => <Link href="/terms" className="underline underline-offset-2 hover:text-ink">{chunks}</Link>,
            })}
          </p>
        </Section>

        <Section eyebrow={t('faq.eyebrow')} title={t('faq.title')}>
          <dl className="grid gap-6 md:grid-cols-2">
            {FAQ.map((id) => (
              <div key={id} className="flex flex-col gap-2">
                <dt className="text-heading font-bold text-ink">{t(`faq.items.${id}.q`)}</dt>
                <dd className="text-body text-body-2">
                  {t.rich(`faq.items.${id}.a`, {
                    seconds: START_TIMEOUT_SECONDS,
                    months: RETENTION_MONTHS,
                    firebase: (chunks) => <a href={FIREBASE_GUIDE_URL} className="underline underline-offset-2 hover:text-ink">{chunks}</a>,
                  })}
                </dd>
              </div>
            ))}
          </dl>
        </Section>

        <section className="mx-auto w-full max-w-[1120px] px-6 pb-20 sm:px-10">
          <div className="bg-brand-wash flex flex-col items-start gap-5 rounded-[28px] border border-line px-8 py-12 sm:px-12">
            <h2 className="text-[30px] leading-[1.15] font-extrabold tracking-title text-ink sm:text-[36px]">{t('closing.title')}</h2>
            <p className="max-w-[560px] text-[17px] text-body-2">{t('closing.body')}</p>
            <ButtonLink href={cta.href} variant="primary" size="lg">{cta.label}</ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-3 px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <span className="flex flex-wrap items-center gap-3 text-label text-muted">
            <span>{t.rich('footer.by', { brand: (chunks) => <a href="https://iautilabs.com" className="font-semibold hover:text-ink">{chunks}</a> })}</span>
            <LanguageSwitcher />
          </span>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
