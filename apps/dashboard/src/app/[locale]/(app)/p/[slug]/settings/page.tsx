import { PLANS } from '@iauti/platform-billing';
import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { Card, CardBody, CardFoot, Code, ErrorNote, PageHeader, Pill, Table, dangerAction, hintClass, labelClass, textLink } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { accountFor } from '@/lib/account';
import { dateTime } from '@/lib/format';
import { canInvite, isInviteError } from '@/lib/team';
import { preferencesOf, shownTopics } from '@/lib/notification-prefs';
import { projectBySlug } from '@/lib/projects';
import { removeMember, revokeInvite } from './actions';
import { InviteForm } from './invite-form';
import { NotificationsForm } from './notifications-form';
import { RenameForm } from './rename-form';

export async function generateMetadata() {
  const t = await getTranslations('Settings');
  return { title: t('title') };
}

export default async function Settings({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ team_error?: string }> }) {
  const { slug } = await params;
  const { team_error: teamErrorCode } = await searchParams;
  const [t, locale] = await Promise.all([getTranslations('Settings'), getLocale()]);
  // The actions send a code; anything else in the query is not shown.
  const teamError = isInviteError(teamErrorCode) || teamErrorCode === 'notWithdrawn' || teamErrorCode === 'notRemoved' ? t(`team.errors.${teamErrorCode}`) : null;
  const { supabase, project, user } = await projectBySlug(slug);
  const [{ data: members, error }, { data: saved }, { data: isOwner }, { account, entitlements }] = await Promise.all([
    supabase.rpc('project_members', { p_project: project.id }),
    supabase.from('notification_preferences').select('feedback, replies, usage').eq('project_id', project.id).eq('user_id', user.id).maybeSingle(),
    supabase.rpc('is_owner', { p_project: project.id }),
    accountFor(supabase, project.account_id),
  ]);
  if (error) throw new Error(error.message);
  const preferences = preferencesOf(saved);
  const owner = isOwner === true;
  // RLS returns pending invites to owners only; everyone else gets none.
  const { data: invites } = owner
    ? await supabase.from('invites').select('id, email, created_at, expires_at').eq('project_id', project.id).is('accepted_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('created_at')
    : { data: [] };
  const gate = canInvite(entitlements);
  const ownerId = account?.owner_id ?? null;

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t('project.title')}>
          <CardBody className="space-y-5">
            <div>
              <div className={`${labelClass} mb-1.5`}>{t('project.name')}</div>
              <RenameForm project={project.id} slug={slug} name={project.name} />
            </div>
            <Row label={t('project.slug')} value={project.slug} hint={t('project.slugHint')} />
            <Row label={t('project.publicKey')} value={project.public_key} hint={t('project.publicKeyHint')} />
            <Row label={t('project.id')} value={project.id} />
            <div className={hintClass}>{t('project.created', { date: dateTime(project.created_at, locale) })}</div>
          </CardBody>
        </Card>
        <Card title={t('notifications.title')} as="section">
          <div id="notifications" className="scroll-mt-6" />
          <CardBody className="space-y-4">
            <p className={hintClass}>{user.email ? t('notifications.intro', { email: user.email }) : t('notifications.introNoEmail')}</p>
            <NotificationsForm project={project.id} slug={slug} topics={shownTopics(owner)} values={{ ...preferences }} />
          </CardBody>
        </Card>
        <Card title={t('team.title', { count: members?.length ?? 0 })} as="section">
          <div id="members" className="scroll-mt-6" />
          {teamError ? <CardBody><ErrorNote>{teamError}</ErrorNote></CardBody> : null}
          <Table head={[t('team.member'), t('team.role'), t('team.since'), '']}>
            {(members ?? []).map((m) => {
              const isProjectOwner = m.user_id === ownerId || m.role === 'owner';
              const self = m.user_id === user.id;
              return (
                <tr key={m.user_id}>
                  <td className="break-all">
                    {m.email} {self ? <Pill>{t('team.you')}</Pill> : null}
                  </td>
                  <td>{m.role === 'owner' || m.role === 'member' ? t(`team.roles.${m.role}`) : m.role}</td>
                  <td className="whitespace-nowrap text-muted">{dateTime(m.created_at, locale)}</td>
                  <td className="text-right">
                    {!isProjectOwner && (owner || self) ? (
                      <form action={removeMember}>
                        <input type="hidden" name="project" value={project.id} />
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="user" value={m.user_id} />
                        <button type="submit" className={dangerAction}>{self ? t('team.leave') : t('team.remove')}</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </Table>
          {owner && (invites ?? []).length > 0 ? (
            <Table head={[t('team.invited'), t('team.sent'), t('team.expires'), '']}>
              {(invites ?? []).map((i) => (
                <tr key={i.id}>
                  <td className="break-all">{i.email} <Pill>{t('team.pending')}</Pill></td>
                  <td className="whitespace-nowrap text-muted">{dateTime(i.created_at, locale)}</td>
                  <td className="whitespace-nowrap text-muted">{dateTime(i.expires_at, locale)}</td>
                  <td className="text-right">
                    <form action={revokeInvite}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="invite" value={i.id} />
                      <button type="submit" className={dangerAction}>{t('team.withdraw')}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </Table>
          ) : null}
          {owner ? (
            gate.allowed ? (
              <CardBody className="space-y-2">
                <div className={labelClass}>{t('team.inviteTitle')}</div>
                <InviteForm project={project.id} slug={slug} />
                <p className={hintClass}>{t('team.inviteHint')}</p>
              </CardBody>
            ) : (
              <CardFoot>
                {t('team.gate', { to: PLANS[gate.upgradeTo].name, plan: entitlements.planName })}{' '}
                <Link href={`/p/${slug}/billing`} className={textLink}>{t('team.seePlans')}</Link>
              </CardFoot>
            )
          ) : (
            <CardFoot>{t('team.ownerOnly')}</CardFoot>
          )}
        </Card>
      </div>
    </>
  );
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <div className={`${labelClass} mb-1.5`}>{label}</div>
      <div className="flex min-w-0 items-center gap-2">
        <Code className="min-w-0 truncate">{value}</Code>
        <CopyButton text={value} />
      </div>
      {hint ? <div className={`${hintClass} mt-1.5`}>{hint}</div> : null}
    </div>
  );
}
