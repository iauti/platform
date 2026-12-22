import type { Metadata } from 'next';
import { Card, Chip, PageHeader, Table } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { dateTime } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { RenameForm } from './rename-form';

export const metadata: Metadata = { title: 'Settings' };

export default async function Settings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, project, user } = await projectBySlug(slug);
  const { data: members, error } = await supabase
    .from('members')
    .select('user_id, role, created_at')
    .eq('project_id', project.id)
    .order('created_at');
  if (error) throw new Error(error.message);

  return (
    <>
      <PageHeader title="Settings" description="Project name, ids and who has access." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Project">
          <div className="space-y-4 p-4">
            <div>
              <div className="mb-1 text-xs font-medium text-gray-500">Name</div>
              <RenameForm project={project.id} slug={slug} name={project.name} />
            </div>
            <Row label="Slug (manifest app id)" value={project.slug} hint="Fixed: apps send it as app.id." />
            <Row label="Public key" value={project.public_key} hint="Safe to ship in the app. It reads the manifest and sends check-ins and feedback, nothing else." />
            <Row label="Project id" value={project.id} />
            <div className="text-xs text-gray-500">Created {dateTime(project.created_at)}</div>
          </div>
        </Card>
        <Card title={`Members (${members?.length ?? 0})`}>
          <Table head={['User', 'Role', 'Since']}>
            {(members ?? []).map((m) => (
              <tr key={m.user_id}>
                <td className="font-mono text-xs">
                  {m.user_id === user.id ? <span className="font-sans text-sm">{user.email} <Chip>you</Chip></span> : m.user_id}
                </td>
                <td className="capitalize">{m.role}</td>
                <td className="text-gray-500">{dateTime(m.created_at)}</td>
              </tr>
            ))}
          </Table>
          <p className="border-t border-line px-4 py-2 text-xs text-gray-400">
            Inviting members is not in the dashboard yet; other members show by user id until the server exposes their emails.
          </p>
        </Card>
      </div>
    </>
  );
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-gray-500">{label}</div>
      <div className="flex items-center gap-2">
        <code className="truncate rounded bg-gray-50 px-2 py-1 font-mono text-xs">{value}</code>
        <CopyButton text={value} />
      </div>
      {hint ? <div className="mt-1 text-xs text-gray-400">{hint}</div> : null}
    </div>
  );
}
