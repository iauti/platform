import type { Metadata } from 'next';
import Link from 'next/link';
import { canUseCloudPush } from '@iauti/platform-billing';
import { Card, CardBody, CardFoot, ErrorNote, PageHeader, Pill, Table, dangerAction, eyebrow, hintClass, panelClass, textLink } from '@/components/ui';
import { accountFor } from '@/lib/account';
import { dateTime, num, platformLabel } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { PROVIDER_INFO, PROVIDER_ORDER, audienceLabel, defaultMessage, manifestPlatforms, overviewOf, summaryLine, viaOptions, type Provider } from '@/lib/push';
import { removeProvider } from './actions';
import { AutoForm } from './auto-form';
import { ComposeForm } from './compose-form';
import { ProviderForm } from './provider-form';

export const metadata: Metadata = { title: 'Push reminders' };

const VIA: Record<string, string> = { cloud: 'IAUTI Cloud', webhook: 'Webhook', onesignal: 'OneSignal' };

export default async function Push({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ push_error?: string }> }) {
  const { slug } = await params;
  const { push_error: pushError } = await searchParams;
  const { supabase, project } = await projectBySlug(slug);
  const { data: isOwner } = await supabase.rpc('is_owner', { p_project: project.id });
  const header = <PageHeader title="Push reminders" description="Remind people on an old version to update. Update reminders only: no marketing." />;
  if (isOwner !== true) {
    return (
      <>
        {header}
        <Card><CardBody><p className={hintClass}>Only owners of this app set up and send push reminders.</p></CardBody></Card>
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
  const vias = viaOptions(overview.cloudPush, [...configured.keys()]);

  const providerBlock = (provider: Provider) => {
    const info = PROVIDER_INFO[provider];
    const saved = configured.get(provider);
    const locked = info.cloud && !overview.cloudPush;
    return (
      <div key={provider} className={`${panelClass} space-y-3 p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-control font-bold text-ink">{info.label}</span>
          {saved ? <Pill tone="success" dot>on</Pill> : locked ? <Pill>Indie and up</Pill> : null}
        </div>
        <p className={hintClass}>{info.blurb}</p>
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-label text-body-2">
            <span>{summaryLine(provider, saved.summary)}. Updated {dateTime(saved.updatedAt)}.</span>
            <form action={removeProvider}>
              <input type="hidden" name="project" value={project.id} />
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="provider" value={provider} />
              <button type="submit" className={dangerAction}>Remove</button>
            </form>
          </div>
        ) : null}
        {locked ? null : (
          <details open={!saved}>
            <summary className={`${textLink} cursor-pointer text-label`}>{saved ? 'Replace credentials' : 'Set up'}</summary>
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
        <Card title="Providers" as="section">
          <div id="providers" className="scroll-mt-6" />
          <CardBody className="space-y-5">
            {pushError ? <ErrorNote>{pushError}</ErrorNote> : null}
            <div className="space-y-3">
              <div className={eyebrow}>Your own provider · every plan</div>
              <div className="grid gap-3 lg:grid-cols-2">{PROVIDER_ORDER.filter((p) => !PROVIDER_INFO[p].cloud).map(providerBlock)}</div>
            </div>
            <div className="space-y-3">
              <div className={eyebrow}>IAUTI Cloud delivery · Pro</div>
              {!overview.cloudPush ? (
                <p className={hintClass}>{gate.allowed ? null : gate.message} <Link href={`/p/${slug}/billing`} className={textLink}>See Pro</Link></p>
              ) : null}
              <div className="grid gap-3 lg:grid-cols-3">{PROVIDER_ORDER.filter((p) => PROVIDER_INFO[p].cloud).map(providerBlock)}</div>
            </div>
          </CardBody>
          <CardFoot>Keys are encrypted and never shown again, not even to you. Saving replaces them.</CardFoot>
        </Card>

        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <Card title="Send a reminder" as="section">
            <CardBody>
              <ComposeForm project={project.id} slug={slug} platforms={platforms} defaults={defaults} vias={vias} />
            </CardBody>
          </Card>
          <Card title="Automatic reminders" actions={overview.cloudPush ? null : <Pill>Pro</Pill>} as="section">
            <CardBody className="space-y-3">
              <AutoForm project={project.id} slug={slug} newVersionDays={overview.settings.newVersionDays} belowMinimumDays={overview.settings.belowMinimumDays} allowed={overview.cloudPush} />
              {!overview.cloudPush ? <p className={hintClass}>Automatic reminders go through IAUTI Cloud. <Link href={`/p/${slug}/billing`} className={textLink}>See Pro</Link></p> : null}
            </CardBody>
          </Card>
        </div>

        <Card title="History" as="section">
          <Table head={['When', 'Who', 'Through', 'Sent', 'Failed', 'Invalid', 'Skipped', 'Status']} empty="No reminders sent yet." minWidth={720}>
            {(sendsRes.data ?? []).map((s) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap text-muted">{dateTime(s.created_at)}</td>
                <td>
                  {audienceLabel({ ...(s.audience as object), platform: platformLabel(s.platform) })}{' '}
                  {s.kind === 'auto' ? <Pill>auto</Pill> : null}
                </td>
                <td>{VIA[s.via] ?? s.via}</td>
                <td className="tabular-nums">{num(s.sent)}</td>
                <td className="tabular-nums">{num(s.failed)}</td>
                <td className="tabular-nums" title="Tokens the provider says are gone; removed from the install">{num(s.invalid)}</td>
                <td className="tabular-nums" title="Had a reminder in the last 7 days">{num(s.capped)}</td>
                <td>
                  <Pill tone={s.status === 'done' ? 'success' : s.status === 'failed' ? 'danger' : 'warn'} dot>{s.status}</Pill>
                  {s.error ? <span className="ml-2 font-mono text-meta text-muted">{s.error}</span> : null}
                </td>
              </tr>
            ))}
          </Table>
          <CardFoot>One reminder per install a week, whatever the route. Webhook and OneSignal count as sent once your endpoint or OneSignal accepted them.</CardFoot>
        </Card>
      </div>
    </>
  );
}
