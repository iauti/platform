import type { Metadata } from 'next';
import { Card, CardBody, CardFoot, Code, PageHeader, Pill, Table, hintClass, labelClass } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { dateTime } from '@/lib/format';
import { preferenceOptions, preferencesOf } from '@/lib/notification-prefs';
import { projectBySlug } from '@/lib/projects';
import { NotificationsForm } from './notifications-form';
import { RenameForm } from './rename-form';

export const metadata: Metadata = { title: 'Settings' };

export default async function Settings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, project, user } = await projectBySlug(slug);
  const [{ data: members, error }, { data: saved }] = await Promise.all([
    supabase.from('members').select('user_id, role, created_at').eq('project_id', project.id).order('created_at'),
    supabase.from('notification_preferences').select('feedback, replies').eq('project_id', project.id).eq('user_id', user.id).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  const preferences = preferencesOf(saved);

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
            <NotificationsForm project={project.id} slug={slug} options={preferenceOptions()} values={{ ...preferences }} />
          </CardBody>
        </Card>
        <Card title={`Members (${members?.length ?? 0})`}>
          <Table head={['User', 'Role', 'Since']}>
            {(members ?? []).map((m) => (
              <tr key={m.user_id}>
                <td className="font-mono text-label break-all">
                  {m.user_id === user.id ? <span className="font-sans text-control">{user.email} <Pill>you</Pill></span> : m.user_id}
                </td>
                <td className="capitalize">{m.role}</td>
                <td className="whitespace-nowrap text-muted">{dateTime(m.created_at)}</td>
              </tr>
            ))}
          </Table>
          <CardFoot>
            Inviting members is not in the dashboard yet; other members show by user id until the server exposes their emails.
          </CardFoot>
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
