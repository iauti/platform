import Link from 'next/link';
import { LegalLinks } from '@/components/legal-links';
import { ButtonLink, Card, CardBody, CodeBlock, Logo } from '@/components/ui';
import { BACKENDS, DOCS_URL, FAQ, FEATURES, PLAN_CARDS, REPO_URL, SNIPPET } from '@/lib/landing';

const SIGN_UP = '/login';
export const DASHBOARD = '/dashboard';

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

/** The public page at `/`. Signed in, every call to action opens the dashboard instead of sign-in. */
export function Landing({ signedIn = false }: { signedIn?: boolean }) {
  const cta = signedIn ? { href: DASHBOARD, label: 'Go to dashboard' } : { href: SIGN_UP, label: 'Start free' };
  return (
    <div className="min-h-screen bg-ground">
      <header className="sticky top-0 z-10 border-b border-line bg-ground/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-4 py-3 sm:px-10">
          <Link href="/" aria-label="IAUTI Platform">
            <Logo />
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Main">
            <a href="#features" className="hidden rounded-full px-3 py-1.5 text-control font-semibold text-body-2 hover:text-ink sm:inline">Features</a>
            <a href="#pricing" className="hidden rounded-full px-3 py-1.5 text-control font-semibold text-body-2 hover:text-ink sm:inline">Pricing</a>
            <a href={DOCS_URL} className="hidden rounded-full px-3 py-1.5 text-control font-semibold text-body-2 hover:text-ink sm:inline">Docs</a>
            {signedIn ? null : (
              <span className="hidden min-[440px]:contents">
                <ButtonLink href={SIGN_UP} variant="ghost" size="sm">Sign in</ButtonLink>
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
              <Eyebrow>For teams that ship mobile apps</Eyebrow>
              <h1 className="text-[38px] leading-[1.08] font-extrabold tracking-display text-ink sm:text-[52px]">
                Old app versions break things. <span className="bg-brand-text text-clip">Decide which ones may run.</span>
              </h1>
              <p className="max-w-[560px] text-[18px] leading-relaxed text-body-2">
                Update rules, in-app notices, feedback with screenshots and push reminders for users on old builds — one SDK for React Native, iOS and Android, one dashboard for every app you ship.
              </p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href={cta.href} variant="primary" size="lg">{cta.label}</ButtonLink>
                <ButtonLink href={REPO_URL} variant="secondary" size="lg">See the SDK on GitHub</ButtonLink>
              </div>
              <p className="text-label text-muted">Free for one app. No card needed. MIT-licensed SDKs, data in the EU.</p>
            </div>
            <CodeBlock className="min-w-0 overflow-x-auto text-[13px] leading-[1.6]" aria-label="Setup in a React Native app">{SNIPPET}</CodeBlock>
          </div>
        </section>

        <Section id="features" eyebrow="What you get" title="Ship a fix — and make sure it reaches everyone." intro="Each piece works on its own. Use the ones you need; the dashboard shows them per app.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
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

        <Section eyebrow="No lock-in" title="Your backend, your rules." intro="Every backend piece is a plugin. Start on IAUTI Cloud and move the manifest to your own storage later — or never use the cloud at all.">
          <ul className="flex flex-wrap gap-2">
            {BACKENDS.map((b) => (
              <li key={b} className="rounded-full border border-line bg-surface px-4 py-2 text-control font-semibold text-ink">{b}</li>
            ))}
          </ul>
          <p className="max-w-[680px] text-body text-body-2">
            The rules are evaluated on the device by a pure function, with the same spec and conformance cases on every SDK. The server never decides what a user sees — so a slow network never blocks your app.
          </p>
        </Section>

        <Section id="pricing" eyebrow="Pricing" title="Start free. Upgrade for more apps, installs or your team." intro="Both plans include update rules, notices, feedback, review moments and push reminders.">
          <div className="grid gap-4 md:grid-cols-2">
            {PLAN_CARDS.map((p) => (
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
                    {p.items.map((i) => (
                      <li key={i} className="flex gap-2"><span aria-hidden className="text-accent-text">✓</span>{i}</li>
                    ))}
                  </ul>
                  <ButtonLink href={cta.href} variant={p.id === 'pro' ? 'primary' : 'secondary'} className="mt-auto w-full">
                    {signedIn ? cta.label : p.id === 'pro' ? 'Start free, upgrade later' : 'Start free'}
                  </ButtonLink>
                </CardBody>
              </Card>
            ))}
          </div>
          <p className="text-label text-muted">
            Consumers can withdraw within 14 days and pay only for the days used. See the <Link href="/terms" className="underline underline-offset-2 hover:text-ink">terms</Link>.
          </p>
        </Section>

        <Section eyebrow="FAQ" title="Before you add an SDK to your app.">
          <dl className="grid gap-6 md:grid-cols-2">
            {FAQ.map((f) => (
              <div key={f.q} className="flex flex-col gap-2">
                <dt className="text-heading font-bold text-ink">{f.q}</dt>
                <dd className="text-body text-body-2">{f.a}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <section className="mx-auto w-full max-w-[1120px] px-6 pb-20 sm:px-10">
          <div className="bg-brand-wash flex flex-col items-start gap-5 rounded-[28px] border border-line px-8 py-12 sm:px-12">
            <h2 className="text-[30px] leading-[1.15] font-extrabold tracking-title text-ink sm:text-[36px]">Your next release, under control.</h2>
            <p className="max-w-[560px] text-[17px] text-body-2">Create a project, paste the key into your app, publish your first rule. One app is free for as long as you want.</p>
            <ButtonLink href={cta.href} variant="primary" size="lg">{cta.label}</ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-3 px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <span className="text-label text-muted">
            IAUTI Platform by <a href="https://iautilabs.com" className="font-semibold hover:text-ink">IAUTI LABS</a>
          </span>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
