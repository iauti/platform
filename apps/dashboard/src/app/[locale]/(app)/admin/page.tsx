import type { Metadata } from 'next';
import { Link } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { Button, ButtonLink, Card, Logo, PageHeader, Pill, Stat, Table, textLink } from '@/components/ui';
import { ago, num, pct } from '@/lib/format';
import { session } from '@/lib/projects';

export const metadata: Metadata = { title: 'Admin' };

/** Platform admins only: every project on this instance and everyone who signed in. */
export default async function Admin() {
  const { supabase, user, isAdmin } = await session();
  if (!isAdmin) notFound();

  const [overviewRes, usersRes] = await Promise.all([supabase.rpc('admin_overview'), supabase.rpc('admin_users')]);
  const error = overviewRes.error ?? usersRes.error;
  if (error) throw new Error(error.message);
  const projects = overviewRes.data ?? [];
  const users = usersRes.data ?? [];

  const sum = (f: (p: (typeof projects)[number]) => number) => projects.reduce((s, p) => s + Number(f(p)), 0);
  const active30 = sum((p) => p.active_30d);
  const outdated = sum((p) => p.outdated_required) + sum((p) => p.outdated_recommended);

  return (
    <main className="min-w-0 px-4 py-7 sm:px-6 md:px-10 md:py-9">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8"><Logo /></div>
        <PageHeader title="All projects" description="Everything on this IAUTI Platform instance. Only platform admins see this page.">
          <ButtonLink href="/new" variant="primary">Add an app</ButtonLink>
          <form action="/auth/signout" method="post"><Button type="submit" variant="secondary">Sign out</Button></form>
        </PageHeader>

        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
          <Stat label="Projects" value={num(projects.length)} sub={`${num(users.length)} dashboard users`} />
          <Stat label="Active installs (7d)" value={num(sum((p) => p.active_7d))} sub={`${num(sum((p) => p.active_1d))} today`} />
          <Stat label="Active installs (30d)" value={num(active30)} sub={`${num(sum((p) => p.installs))} ever`} />
          <Stat
            label="Told to update (30d)"
            value={num(outdated)}
            sub={`${pct(outdated, active30)} of active`}
            tone={sum((p) => p.outdated_required) > 0 ? 'danger' : outdated > 0 ? 'warn' : 'neutral'}
          />
          <Stat label="New feedback" value={num(sum((p) => p.reports_new))} sub={`${num(sum((p) => p.reports_7d))} this week`} tone={sum((p) => p.reports_new) > 0 ? 'warn' : 'neutral'} />
        </div>

        <Card title="Projects" className="mb-6">
          <Table
            head={['Project', 'Active 1d / 7d / 30d', 'Must update', 'Should update', 'Reachable', 'Last check-in', 'Feedback new / total', 'Rules', 'Members']}
            empty="No projects yet."
          >
            {projects.map((p) => (
              <tr key={p.project_id}>
                <td>
                  <Link href={`/p/${p.slug}`} className={textLink}>{p.name}</Link>
                  <div className="font-mono text-meta text-muted">{p.slug}</div>
                </td>
                <td className="tabular-nums">{num(p.active_1d)} / {num(p.active_7d)} / {num(p.active_30d)}</td>
                <td className="tabular-nums">{p.outdated_required ? <Pill tone="danger">{num(p.outdated_required)}</Pill> : '–'}</td>
                <td className="tabular-nums">{p.outdated_recommended ? <Pill tone="warn">{num(p.outdated_recommended)}</Pill> : '–'}</td>
                <td className="tabular-nums" title="Installs with a user id / with a push token">{num(p.identified)} / {num(p.with_push)}</td>
                <td className="whitespace-nowrap text-body-2">{ago(p.last_check_in)}</td>
                <td className="tabular-nums">
                  <Link href={`/p/${p.slug}/feedback`} className="hover:text-accent-text">
                    {p.reports_new ? <Pill tone="accent">{num(p.reports_new)}</Pill> : '0'} / {num(p.reports)}
                  </Link>
                  {p.last_report ? <div className="text-meta text-muted">{ago(p.last_report)}</div> : null}
                </td>
                <td className="whitespace-nowrap text-body-2">
                  r{p.manifest_revision ?? '–'}
                  <div className="text-meta text-muted">{ago(p.manifest_published)}</div>
                </td>
                <td className="tabular-nums">{num(p.members)}</td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Dashboard users">
          <Table head={['Email', 'Role', 'Projects', 'Signed up', 'Last sign-in']} empty="Nobody has signed in yet.">
            {users.map((u) => (
              <tr key={u.user_id}>
                <td>{u.email}{u.email === user.email ? <span className="ml-1 text-meta text-muted">(you)</span> : null}</td>
                <td>{u.is_admin ? <Pill tone="accent">admin</Pill> : <Pill>user</Pill>}</td>
                <td className="text-body-2">{u.projects.length ? u.projects.join(', ') : '–'}</td>
                <td className="whitespace-nowrap text-body-2">{ago(u.created_at)}</td>
                <td className="whitespace-nowrap text-body-2">{ago(u.last_sign_in_at)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </main>
  );
}
