import type { Metadata } from 'next';
import { canCreateApp } from '@iauti/platform-billing';
import { Link } from '@/i18n/navigation';
import { Logo, textLink } from '@/components/ui';
import { myAccount } from '@/lib/account';
import { session } from '@/lib/projects';
import { apiHostFor } from '@/lib/snippets';
import { AddAppWizard } from './wizard';

export const metadata: Metadata = { title: 'Add an app' };

export default async function NewProject() {
  const { projects, user, supabase, isAdmin } = await session();
  // The same gate create_app enforces in the database; here it explains the limit up front.
  const { account, entitlements, usage } = await myAccount(supabase);
  const gate = isAdmin ? ({ allowed: true } as const) : canCreateApp(entitlements, usage.apps);
  const owned = projects.find((p) => account && p.account_id === account.id);
  return (
    <div className="flex min-h-screen flex-col items-center gap-8 px-4 pt-6 pb-16 sm:px-6 sm:pt-7">
      <header className="flex w-full max-w-[1120px] items-center justify-between gap-4">
        <Link href="/dashboard" className="rounded-control outline-none focus-visible:shadow-focus"><Logo /></Link>
        {projects.length ? (
          <Link href="/dashboard" className="text-control font-semibold text-muted hover:text-ink">Cancel</Link>
        ) : (
          <form action="/auth/signout" method="post"><button className="text-control font-semibold text-muted hover:text-ink">Sign out</button></form>
        )}
      </header>
      <main className="w-full max-w-[760px]">
        {/* Always the wizard, so a refresh after "Create" (the plan limit is now reached) keeps it
            mounted on its Done step with the new key; it shows the limit on the other steps. */}
        <AddAppWizard
          apiHost={apiHostFor(process.env.NEXT_PUBLIC_SUPABASE_URL)}
          first={projects.length === 0}
          {...(gate.allowed ? {} : { blocked: { message: gate.message, ...(owned ? { plansHref: `/p/${owned.slug}/billing` } : {}) } })}
        />
        <p className="mt-8 text-center text-label text-muted">
          Signed in as {user.email}
          {projects.length ? <> · <Link href="/dashboard" className={textLink}>Back to projects</Link></> : null}
        </p>
      </main>
    </div>
  );
}
