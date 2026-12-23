import type { Metadata } from 'next';
import { Button, ButtonLink, Card, CardBody, ErrorNote, Logo, Notice, hintClass } from '@/components/ui';
import { LegalLinks } from '@/components/legal-links';
import { dateTime } from '@/lib/format';
import { supabaseServer } from '@/lib/supabase/server';
import { maskEmail } from '@/lib/team';
import { acceptInvite } from './actions';

export const metadata: Metadata = { title: 'Invite', robots: { index: false } };

/**
 * The link in the invite mail. Signed-out visitors were sent through /login?next=/invite/<token>
 * by the proxy, so here someone is always signed in; the token is never stored, only its hash.
 */
export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const supabase = await supabaseServer();
  const [{ data: claims }, { data: rows }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc('invite_preview', { p_token: token }),
  ]);
  const invite = rows?.[0] ?? null;
  const signedInAs = typeof claims?.claims?.email === 'string' ? claims.claims.email : null;
  const next = `/invite/${encodeURIComponent(token)}`;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-ground px-6 py-10">
      <Logo />
      <Card className="w-full max-w-[460px]">
        <CardBody className="space-y-4">
          {!invite ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-title text-ink">This invite does not exist</h1>
              <p className={hintClass}>Check that you opened the whole link from the mail, or ask the owner to invite you again.</p>
            </>
          ) : invite.state === 'accepted' ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-title text-ink">Already used</h1>
              <p className={hintClass}>This invite to {invite.project_name} was accepted.</p>
              <ButtonLink href={`/p/${invite.project_slug}`}>Open {invite.project_name}</ButtonLink>
            </>
          ) : invite.state !== 'pending' ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-title text-ink">This invite {invite.state === 'revoked' ? 'was withdrawn' : 'has expired'}</h1>
              <p className={hintClass}>Ask the owner of {invite.project_name} for a new one.</p>
            </>
          ) : !invite.email_matches ? (
            <>
              <h1 className="text-[22px] font-extrabold tracking-title text-ink">Join {invite.project_name}</h1>
              <Notice tone="warn">
                This invite is for <b>{maskEmail(invite.email)}</b>, but you are signed in as <b>{signedInAs ?? 'another address'}</b>.
                Sign in with the invited address to accept it.
              </Notice>
              <form action="/auth/signout" method="post">
                <input type="hidden" name="next" value={next} />
                <Button type="submit">Sign in with another address</Button>
              </form>
            </>
          ) : (
            <>
              <h1 className="text-[22px] font-extrabold tracking-title text-ink">Join {invite.project_name}</h1>
              <p className="text-body text-body-2">
                You were invited to see this app&apos;s feedback, installs and update rules on IAUTI Platform.
              </p>
              {error ? <ErrorNote>{error}</ErrorNote> : null}
              <form action={acceptInvite}>
                <input type="hidden" name="token" value={token} />
                <Button type="submit">Accept and open {invite.project_name}</Button>
              </form>
              <p className={hintClass}>The link works until {dateTime(invite.expires_at)}.</p>
            </>
          )}
        </CardBody>
      </Card>
      <LegalLinks />
    </div>
  );
}
