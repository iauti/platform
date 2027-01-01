import type { Metadata } from 'next';
import { Link } from '@/i18n/navigation';
import { Card, CardBody, CardFoot, Code, ErrorNote, PageHeader, Pill, Table, dangerAction, hintClass, labelClass, textLink } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { accountFor } from '@/lib/account';
import { dateTime } from '@/lib/format';
import { canInvite } from '@/lib/team';
import { preferenceOptions, preferencesOf } from '@/lib/notification-prefs';
import { projectBySlug } from '@/lib/projects';
import { removeMember, revokeInvite } from './actions';
import { InviteForm } from './invite-form';
import { NotificationsForm } from './notifications-form';
import { RenameForm } from './rename-form';

export const metadata: Metadata = { title: 'Settings' };

export default async function Settings({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ team_error?: string }> }) {
  const { slug } = await params;
  const { team_error: teamError } = await searchParams;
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
      <PageHeader title="Settings" description="Project name, ids, your notifications and who has access." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Project">
          <CardBody className="space-y-5">
            <div>
              <div className={`${labelClass} mb-1.5`}>Name</div>
              <RenameForm project={project.id} slug={slug} name={project.name} />
            </div>
            <Row label="Slug (manifest app id)" value={project.slug} hint="Fixed: apps send it as app.id." />
            <Row label="Public key" value={project.public_key} hint="Safe to ship in the app. It reads the manifest and sends check-ins and feedback, nothing else." />
            <Row label="Project id" value={project.id} />
            <div className={hintClass}>Created {dateTime(project.created_at)}</div>
          </CardBody>
        </Card>
        <Card title="Email notifications" as="section">
          <div id="notifications" className="scroll-mt-6" />
          <CardBody className="space-y-4">
            <p className={hintClass}>Mail to {user.email ?? 'you'} about this app. Billing mail always goes to the account owner.</p>
            <NotificationsForm project={project.id} slug={slug} options={preferenceOptions(owner)} values={{ ...preferences }} />
          </CardBody>
        </Card>
        <Card title={`Members (${members?.length ?? 0})`} as="section">
          <div id="members" className="scroll-mt-6" />
          {teamError ? <CardBody><ErrorNote>{teamError}</ErrorNote></CardBody> : null}
          <Table head={['Member', 'Role', 'Since', '']}>
            {(members ?? []).map((m) => {
              const isProjectOwner = m.user_id === ownerId || m.role === 'owner';
              const self = m.user_id === user.id;
              return (
                <tr key={m.user_id}>
                  <td className="break-all">
                    {m.email} {self ? <Pill>you</Pill> : null}
                  </td>
                  <td className="capitalize">{m.role}</td>
                  <td className="whitespace-nowrap text-muted">{dateTime(m.created_at)}</td>
                  <td className="text-right">
                    {!isProjectOwner && (owner || self) ? (
                      <form action={removeMember}>
                        <input type="hidden" name="project" value={project.id} />
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="user" value={m.user_id} />
                        <button type="submit" className={dangerAction}>{self ? 'Leave' : 'Remove'}</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </Table>
          {owner && (invites ?? []).length > 0 ? (
            <Table head={['Invited', 'Sent', 'Expires', '']}>
              {(invites ?? []).map((i) => (
                <tr key={i.id}>
                  <td className="break-all">{i.email} <Pill>pending</Pill></td>
                  <td className="whitespace-nowrap text-muted">{dateTime(i.created_at)}</td>
                  <td className="whitespace-nowrap text-muted">{dateTime(i.expires_at)}</td>
                  <td className="text-right">
                    <form action={revokeInvite}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="invite" value={i.id} />
                      <button type="submit" className={dangerAction}>Withdraw</button>
                    </form>
                  </td>
                </tr>
              ))}
            </Table>
          ) : null}
          {owner ? (
            gate.allowed ? (
              <CardBody className="space-y-2">
                <div className={labelClass}>Invite by email</div>
                <InviteForm project={project.id} slug={slug} />
                <p className={hintClass}>They get a link that works for 7 days, only for that address. Members see the app's reports, installs and rules, not billing.</p>
              </CardBody>
            ) : (
              <CardFoot>
                {gate.message}{' '}
                <Link href={`/p/${slug}/billing`} className={textLink}>See plans</Link>
              </CardFoot>
            )
          ) : (
            <CardFoot>Only the account owner invites and removes members.</CardFoot>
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
