import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { PLANS, canUseCloudPush } from '@iauti/platform-billing';
import { Card, CardBody, CardFoot, ErrorNote, PageHeader, Pill, Table, dangerAction, eyebrow, hintClass, panelClass, textLink } from '@/components/ui';
import { accountFor } from '@/lib/account';
import { dateTime, num, platformLabel } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { PROVIDER_INFO, PROVIDER_ORDER, audienceLabel, defaultMessage, isPushErrorKey, manifestPlatforms, overviewOf, summaryLine, viaOptions, type Provider } from '@/lib/push';
import { removeProvider } from './actions';
import { AutoForm } from './auto-form';
import { ComposeForm } from './compose-form';
import { ProviderForm } from './provider-form';

export async function generateMetadata() {
  const t = await getTranslations('Push');
  return { title: t('title') };
}

// Route names in the history: product names, the same in every language.
const VIA: Record<string, string> = { cloud: 'IAUTI Cloud', webhook: 'Webhook', onesignal: 'OneSignal' };
const SEND_STATUSES = ['sending', 'done', 'failed'] as const;
const isSendStatus = (s: string): s is (typeof SEND_STATUSES)[number] => (SEND_STATUSES as readonly string[]).includes(s);

export default async function Push({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ push_error?: string }> }) {
  const { slug } = await params;
  const { push_error: pushError } = await searchParams;
  const [t, locale] = await Promise.all([getTranslations('Push'), getLocale()]);
  const { supabase, project } = await projectBySlug(slug);
  const { data: isOwner } = await supabase.rpc('is_owner', { p_project: project.id });
  const header = <PageHeader title={t('title')} description={t('description')} />;
  if (isOwner !== true) {
    return (
      <>
        {header}
        <Card><CardBody><p className={hintClass}>{t('ownersOnly')}</p></CardBody></Card>
      </>
    );
  }

  const [overviewRes, liveRes, sendsRes, { entitlements }] = await Promise.all([
    supabase.rpc('push_overview', { p_project: project.id }),
    supabase.from('manifests').select('manifest').eq('project_id', project.id).maybeSingle(),
    supabase.from('push_sends').select('id, kind, via, platform, audience, status, matched, capped, claimed, sent, failed, invalid, error, created_at').eq('project_id', project.id).order('created_at', { ascending: false }).limit(50),
    accountFor(supabase, project.account_id),
  ]);
  if (overviewRes.error) throw new Error(overviewRes.error.message);
  const overview = overviewOf(overviewRes.data);
  const gate = canUseCloudPush(entitlements);
  const configured = new Map(overview.providers.map((p) => [p.provider, p]));
  const manifest = liveRes.data?.manifest ?? null;
  const platforms = manifestPlatforms(manifest);
  const defaults = Object.fromEntries(platforms.map((p) => [p, defaultMessage(manifest, p)]));
  const vias = viaOptions(overview.cloudPush, [...configured.keys()]).map((v) => ({ value: v, label: t(`via.${v}`) }));
  // The plan gate's sentence, in this language (the billing package's own text is English).
  const gateMessage = gate.allowed
    ? null
    : gate.reason === 'install_cap'
      ? `${t('providers.installCap', { plan: entitlements.planName, limit: num(entitlements.monthlyActiveInstalls, locale) })} ${gate.upgradeTo === entitlements.plan ? t('providers.installCapContact', { limit: num(entitlements.monthlyActiveInstalls, locale) }) : t('providers.installCapUpgrade', { plan: PLANS[gate.upgradeTo].name })}`
      : t('providers.cloudGate', { plan: PLANS[gate.upgradeTo].name, current: entitlements.planName });

  const providerBlock = (provider: Provider) => {
    const info = PROVIDER_INFO[provider];
    const saved = configured.get(provider);
    const locked = info.cloud && !overview.cloudPush;
    return (
      <div key={provider} className={`${panelClass} space-y-3 p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-control font-bold text-ink">{info.label}</span>
          {saved ? <Pill tone="success" dot>{t('providers.on')}</Pill> : locked ? <Pill>{t('providers.indieUp')}</Pill> : null}
        </div>
        <p className={hintClass}>{t(`providers.blurb.${provider}`)}</p>
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-label text-body-2">
            <span>{t('providers.updated', { summary: summaryLine(t, provider, saved.summary), date: dateTime(saved.updatedAt, locale) })}</span>
            <form action={removeProvider}>
              <input type="hidden" name="project" value={project.id} />
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="provider" value={provider} />
              <button type="submit" className={dangerAction}>{t('providers.remove')}</button>
            </form>
          </div>
        ) : null}
        {locked ? null : (
          <details open={!saved}>
            <summary className={`${textLink} cursor-pointer text-label`}>{saved ? t('providers.replace') : t('providers.setUp')}</summary>
            <div className="pt-3"><ProviderForm project={project.id} slug={slug} provider={provider} configured={Boolean(saved)} /></div>
          </details>
        )}
      </div>
    );
  };

  return (
    <>
      {header}
      <div className="space-y-6">
        <Card title={t('providers.title')} as="section">
          <div id="providers" className="scroll-mt-6" />
          <CardBody className="space-y-5">
            {pushError ? <ErrorNote>{t(`errors.${isPushErrorKey(pushError) ? pushError : 'generic'}`)}</ErrorNote> : null}
            <div className="space-y-3">
              <div className={eyebrow}>{t('providers.own')}</div>
              <div className="grid gap-3 lg:grid-cols-2">{PROVIDER_ORDER.filter((p) => !PROVIDER_INFO[p].cloud).map(providerBlock)}</div>
            </div>
            <div className="space-y-3">
              <div className={eyebrow}>{t('providers.cloud')}</div>
              {gateMessage ? (
                <p className={hintClass}>{gateMessage} <Link href={`/p/${slug}/billing`} className={textLink}>{t('providers.seePlans')}</Link></p>
              ) : null}
              <div className="grid gap-3 lg:grid-cols-3">{PROVIDER_ORDER.filter((p) => PROVIDER_INFO[p].cloud).map(providerBlock)}</div>
            </div>
          </CardBody>
          <CardFoot>{t('providers.foot')}</CardFoot>
        </Card>

        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <Card title={t('compose.title')} as="section">
            <CardBody>
              <ComposeForm project={project.id} slug={slug} platforms={platforms} defaults={defaults} vias={vias} />
            </CardBody>
          </Card>
          <Card title={t('auto.title')} actions={overview.cloudPush ? null : <Pill>Pro</Pill>} as="section">
            <CardBody className="space-y-3">
              <AutoForm project={project.id} slug={slug} newVersionDays={overview.settings.newVersionDays} belowMinimumDays={overview.settings.belowMinimumDays} allowed={overview.cloudPush} />
              {!overview.cloudPush ? <p className={hintClass}>{t.rich('auto.cloudOnly', { link: (c) => <Link href={`/p/${slug}/billing`} className={textLink}>{c}</Link> })}</p> : null}
            </CardBody>
          </Card>
        </div>

        <Card title={t('history.title')} as="section">
          <Table
            head={[t('history.when'), t('history.who'), t('history.through'), t('history.sent'), t('history.failed'), t('history.invalid'), t('history.skipped'), t('history.status')]}
            empty={t('history.empty')}
            minWidth={720}
          >
            {(sendsRes.data ?? []).map((s) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap text-muted">{dateTime(s.created_at, locale)}</td>
                <td>
                  {audienceLabel(t, { ...(s.audience as object), platform: platformLabel(s.platform) })}{' '}
                  {s.kind === 'auto' ? <Pill>{t('history.auto')}</Pill> : null}
                </td>
                <td>{VIA[s.via] ?? s.via}</td>
                <td className="tabular-nums">{num(s.sent, locale)}</td>
                <td className="tabular-nums">{num(s.failed, locale)}</td>
                <td className="tabular-nums" title={t('history.invalidTitle')}>{num(s.invalid, locale)}</td>
                <td className="tabular-nums" title={t('history.skippedTitle')}>{num(s.capped, locale)}</td>
                <td>
                  <Pill tone={s.status === 'done' ? 'success' : s.status === 'failed' ? 'danger' : 'warn'} dot>{isSendStatus(s.status) ? t(`history.statuses.${s.status}`) : s.status}</Pill>
                  {s.error ? <span className="ml-2 font-mono text-meta text-muted">{s.error}</span> : null}
                </td>
              </tr>
            ))}
          </Table>
          <CardFoot>{t('history.foot')}</CardFoot>
        </Card>
      </div>
    </>
  );
}
