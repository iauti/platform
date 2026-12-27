/**
 * The `platform` service: test data setup and teardown against the live project.
 *
 * It runs in the e2e runner process only. The service-role and Stripe keys stay here: tests call
 * the functions it yields and get plain data back (no keys, no clients). Before the run it makes
 * sure the dedicated user exists (confirmed, not an admin) and owns nothing; after the run (also
 * after a failure or Ctrl-C) it deletes every `e2e-` project of that user with its reports,
 * storage objects, manifest history and rate-limit rows, cancels and deletes the Stripe test
 * customer, and puts the account back on Free. Only the user itself is left.
 */
import { randomBytes } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { defineService } from 'e2e';
import { DASHBOARD_URL, E2E_EMAIL, SLUG_PREFIX, SUPABASE_URL } from './env.ts';

const BUCKET = 'appops-attachments';

type Admin = SupabaseClient<any, any, any>;

export interface ProjectInfo {
  id: string;
  slug: string;
  name: string;
  publicKey: string;
}

export interface AccountInfo {
  plan: string;
  subscriptionStatus: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
}

export interface WithdrawalInfo {
  status: string;
  refundAmount: number | null;
  /** The Stripe refund's status and metadata.reason (test mode only), when there is a refund. */
  refundStatus: string | null;
  refundReason: string | null;
}

export interface ReportInfo {
  id: string;
  status: string;
  attachments: number;
  storedObjects: number;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run through \`pnpm test:e2e\` (it reads the keychain) or export it.`);
  return value;
}

/** Errors from here end up in the report: keep them to a code and a short message. */
function fail(what: string, error: { message?: string; code?: string } | null | undefined): never {
  throw new Error(`${what}: ${error?.code ?? ''} ${error?.message ?? 'failed'}`.trim());
}

async function findUser(admin: Admin) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail('list users', error);
    const user = data.users.find((u) => u.email?.toLowerCase() === E2E_EMAIL);
    if (user) return user;
    if (data.users.length < 200) return null;
  }
  return null;
}

/** Stripe's REST API with the test key. Refuses a live key outright. */
function stripeClient(secret: string | undefined) {
  if (!secret) return null;
  if (!secret.startsWith('sk_test_') && !secret.startsWith('rk_test_')) {
    throw new Error('STRIPE_SECRET_KEY is not a test-mode key; the e2e suite only touches Stripe test mode.');
  }
  return async function stripe<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Record<string, string> = {}): Promise<T> {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`https://api.stripe.com${path}${method === 'GET' && query ? `?${query}` : ''}`, {
      method,
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/x-www-form-urlencoded' },
      ...(method === 'POST' ? { body: query } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: { code?: string; message?: string } };
    if (!res.ok && res.status !== 404) throw new Error(`Stripe ${method} ${path.replace(/\/(cus|sub)_\w+/g, '/$1_…')}: ${res.status} ${json.error?.code ?? ''}`);
    return json;
  };
}

export const platform = defineService({
  startupTimeout: 60_000,
  shutdownTimeout: 120_000,
  async *start() {
    const admin: Admin = createClient(SUPABASE_URL, required('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const ops = admin.schema('ops');
    const stripe = stripeClient(process.env.STRIPE_SECRET_KEY);
    const runId = randomBytes(3).toString('hex');

    // ── the user ─────────────────────────────────────────────────────────────────────
    let user = await findUser(admin);
    if (!user) {
      const { data, error } = await admin.auth.admin.createUser({ email: E2E_EMAIL, email_confirm: true });
      if (error || !data.user) fail('create the e2e user', error);
      user = data.user;
    } else if (!user.email_confirmed_at) {
      const { error } = await admin.auth.admin.updateUserById(user.id, { email_confirm: true });
      if (error) fail('confirm the e2e user', error);
    }
    const userId = user.id;
    const { data: adminRow, error: adminErr } = await ops.from('admins').select('email').eq('email', E2E_EMAIL).maybeSingle();
    if (adminErr) fail('check the admins table', adminErr);
    if (adminRow) throw new Error(`${E2E_EMAIL} is a platform admin; the suite needs a plain user. Remove it from ops.admins.`);

    const accountRow = async () => {
      const { data, error } = await ops
        .from('accounts')
        .select('id, plan, subscription_status, cancel_at_period_end, stripe_customer_id, stripe_subscription_id')
        .eq('owner_id', userId)
        .maybeSingle();
      if (error) fail('read the account', error);
      return data as null | {
        id: string; plan: string; subscription_status: string | null; cancel_at_period_end: boolean;
        stripe_customer_id: string | null; stripe_subscription_id: string | null;
      };
    };

    /** Projects the e2e user is a member of. Anything that is not `e2e-…` stops the run. */
    const memberProjects = async () => {
      const { data, error } = await ops.from('members').select('project_id, role, projects(id, slug, name, public_key, account_id)').eq('user_id', userId);
      if (error) fail('list the e2e user projects', error);
      return (data ?? []).map((m) => (m as unknown as { projects: { id: string; slug: string; name: string; public_key: string } }).projects).filter(Boolean);
    };

    const deleteProject = async (p: { id: string; slug: string; public_key: string }) => {
      if (!p.slug.startsWith(SLUG_PREFIX)) throw new Error(`refusing to delete ${p.slug}: not an e2e project`);
      // Storage: <project id>/<report id>/<n>-<name>
      const store = admin.storage.from(BUCKET);
      const { data: folders } = await store.list(p.id, { limit: 1000 });
      const paths: string[] = [];
      for (const f of folders ?? []) {
        const { data: files } = await store.list(`${p.id}/${f.name}`, { limit: 1000 });
        for (const file of files ?? []) paths.push(`${p.id}/${f.name}/${file.name}`);
      }
      if (paths.length) {
        const { error } = await store.remove(paths);
        if (error) fail('remove storage objects', error);
      }
      await ops.from('rate_limits').delete().like('bucket', `%${p.public_key}%`);
      // Members, manifests, history, reports, messages, installs and preferences cascade.
      const { error } = await ops.from('projects').delete().eq('id', p.id);
      if (error) fail(`delete project ${p.slug}`, error);
      return paths.length;
    };

    /** Cancel and delete the e2e user's Stripe test customers, then put the account on Free. */
    const resetBilling = async () => {
      const account = await accountRow();
      const customers = new Set<string>();
      if (account?.stripe_customer_id) customers.add(account.stripe_customer_id);
      if (stripe) {
        const found = await stripe<{ data?: { id: string }[] }>('GET', '/v1/customers', { email: E2E_EMAIL, limit: '20' });
        for (const c of found.data ?? []) customers.add(c.id);
        let cancelled = 0;
        for (const id of customers) {
          const subs = await stripe<{ data?: { id: string; status: string }[] }>('GET', '/v1/subscriptions', { customer: id, status: 'all', limit: '20' });
          for (const s of subs.data ?? []) {
            if (s.status === 'canceled' || s.status === 'incomplete_expired') continue;
            await stripe('DELETE', `/v1/subscriptions/${s.id}`);
            cancelled++;
          }
        }
        // Let the platform's webhook record the cancellation before the customer goes away, so a
        // late `subscription.deleted` cannot write a deleted customer back onto the account.
        for (let i = 0; cancelled && i < 20; i++) {
          const a = await accountRow();
          if (!a?.stripe_subscription_id) break;
          await new Promise((r) => setTimeout(r, 1500));
        }
        for (const id of customers) await stripe('DELETE', `/v1/customers/${id}`);
      } else if (customers.size) {
        throw new Error('the e2e account has a Stripe customer but STRIPE_SECRET_KEY is not set: cannot clean it up');
      }
      if (account) {
        // Withdrawals of the e2e account (the withdrawal test writes one per run).
        const { error: wdErr } = await ops.from('withdrawals').delete().eq('account_id', account.id);
        if (wdErr) fail('delete the e2e withdrawals', wdErr);
        const { error } = await ops
          .from('accounts')
          .update({
            plan: 'free', stripe_customer_id: null, stripe_subscription_id: null, subscription_status: null,
            price_lookup_key: null, current_period_end: null, cancel_at_period_end: false, stripe_event_at: null,
            subscription_started_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', account.id);
        if (error) fail('reset the account to Free', error);
      }
      return customers.size;
    };

    const cleanup = async () => {
      const projects = await memberProjects();
      const foreign = projects.filter((p) => !p.slug.startsWith(SLUG_PREFIX));
      if (foreign.length) throw new Error(`the e2e user belongs to non-e2e projects (${foreign.map((p) => p.slug).join(', ')}); not touching them`);
      let objects = 0;
      for (const p of projects) objects += await deleteProject(p);
      const customers = await resetBilling();
      return { projects: projects.map((p) => p.slug), objects, customers };
    };

    const before = await cleanup();
    if (before.projects.length || before.customers) {
      console.log(`[platform] cleaned leftovers of an earlier run: ${before.projects.length} project(s), ${before.objects} file(s), ${before.customers} Stripe customer(s)`);
    }

    const projectBySlug = async (slug: string): Promise<ProjectInfo> => {
      const { data, error } = await ops.from('projects').select('id, slug, name, public_key').eq('slug', slug).maybeSingle();
      if (error) fail('read the project', error);
      if (!data) throw new Error(`no project ${slug}`);
      const p = data as { id: string; slug: string; name: string; public_key: string };
      const { data: member } = await ops.from('members').select('user_id').eq('project_id', p.id).eq('user_id', userId).maybeSingle();
      if (!member) throw new Error(`${slug} does not belong to the e2e user`);
      return { id: p.id, slug: p.slug, name: p.name, publicKey: p.public_key };
    };

    yield {
      runId,
      email: E2E_EMAIL,
      dashboardUrl: DASHBOARD_URL,
      /** A fresh `e2e-<run>-<label>` slug. */
      slug: (label: string) => `${SLUG_PREFIX}${runId}-${label}`.slice(0, 63),
      /**
       * The dashboard confirm URL that signs the browser in as the e2e user: the hashed token of
       * an admin-generated magic link, as the sign-in mail links it (no email sent). Its Continue
       * button posts to /auth/callback.
       * Single use, expires in an hour.
       */
      signInPath: async (next = '/dashboard') => {
        const { data, error } = await admin.auth.admin.generateLink({
          type: 'magiclink',
          email: E2E_EMAIL,
          options: { redirectTo: `${DASHBOARD_URL}/auth/callback` },
        });
        if (error || !data.properties?.hashed_token) fail('generate a magic link', error);
        const q = new URLSearchParams({ token_hash: data.properties.hashed_token, type: 'magiclink', next });
        return `/auth/confirm?${q}`;
      },
      project: projectBySlug,
      /** Notifications off for the e2e member, so reports and replies send no mail. */
      quietNotifications: async (slug: string) => {
        const p = await projectBySlug(slug);
        const { error } = await ops
          .from('notification_preferences')
          .upsert({ project_id: p.id, user_id: userId, feedback: false, replies: false, updated_at: new Date().toISOString() }, { onConflict: 'project_id,user_id' });
        if (error) fail('save notification preferences', error);
      },
      preferences: async (slug: string) => {
        const p = await projectBySlug(slug);
        const { data, error } = await ops.from('notification_preferences').select('feedback, replies').eq('project_id', p.id).eq('user_id', userId).maybeSingle();
        if (error) fail('read notification preferences', error);
        return (data as { feedback: boolean; replies: boolean } | null) ?? null;
      },
      report: async (slug: string, reportId: string): Promise<ReportInfo | null> => {
        const p = await projectBySlug(slug);
        const { data, error } = await ops.from('reports').select('id, status, attachments').eq('project_id', p.id).eq('id', reportId).maybeSingle();
        if (error) fail('read the report', error);
        if (!data) return null;
        const r = data as { id: string; status: string; attachments: unknown[] };
        const { data: files } = await admin.storage.from(BUCKET).list(`${p.id}/${reportId}`, { limit: 100 });
        return { id: r.id, status: r.status, attachments: Array.isArray(r.attachments) ? r.attachments.length : 0, storedObjects: files?.length ?? 0 };
      },
      manifestRevisions: async (slug: string) => {
        const p = await projectBySlug(slug);
        const { data, error } = await ops.from('manifest_history').select('revision').eq('project_id', p.id).order('revision');
        if (error) fail('read the manifest history', error);
        return (data ?? []).map((r) => (r as { revision: number }).revision);
      },
      account: async (): Promise<AccountInfo> => {
        const a = await accountRow();
        return {
          plan: a?.plan ?? 'free',
          subscriptionStatus: a?.subscription_status ?? null,
          cancelAtPeriodEnd: a?.cancel_at_period_end ?? false,
          hasCustomer: Boolean(a?.stripe_customer_id),
        };
      },
      /** The e2e account's withdrawal, with its Stripe refund (test mode), or null. */
      withdrawal: async (): Promise<WithdrawalInfo | null> => {
        const a = await accountRow();
        if (!a) return null;
        const { data, error } = await ops.from('withdrawals').select('status, refund_amount, stripe_refund_id').eq('account_id', a.id).order('received_at', { ascending: false }).limit(1).maybeSingle();
        if (error) fail('read the withdrawal', error);
        if (!data) return null;
        const w = data as { status: string; refund_amount: number | null; stripe_refund_id: string | null };
        const refund = w.stripe_refund_id && stripe ? await stripe<{ status?: string; metadata?: { reason?: string } }>('GET', `/v1/refunds/${w.stripe_refund_id}`) : null;
        return { status: w.status, refundAmount: w.refund_amount, refundStatus: refund?.status ?? null, refundReason: refund?.metadata?.reason ?? null };
      },
      /**
       * A project made directly in the database (the web tests make theirs through the dashboard):
       * for the live mobile test, which needs one before any browser runs.
       */
      createProject: async (label: string, manifest: Record<string, unknown>): Promise<ProjectInfo> => {
        const slug = `${SLUG_PREFIX}${runId}-${label}`.slice(0, 63);
        const account = await accountRow();
        const { data, error } = await ops.from('projects').insert({ slug, name: `E2E ${label}`, account_id: account?.id ?? null }).select('id, slug, name, public_key').single();
        if (error || !data) fail('create the project', error);
        const p = data as { id: string; slug: string; name: string; public_key: string };
        const { error: mErr } = await ops.from('members').insert({ project_id: p.id, user_id: userId, role: 'owner' });
        if (mErr) fail('add the e2e owner', mErr);
        const { error: xErr } = await ops.from('manifests').insert({ project_id: p.id, manifest: { ...manifest, app: slug }, updated_by: userId });
        if (xErr) fail('seed the manifest', xErr);
        const { error: nErr } = await ops
          .from('notification_preferences')
          .upsert({ project_id: p.id, user_id: userId, feedback: false, replies: false, updated_at: new Date().toISOString() }, { onConflict: 'project_id,user_id' });
        if (nErr) fail('quiet notifications', nErr);
        return { id: p.id, slug: p.slug, name: p.name, publicKey: p.public_key };
      },
      /** Publish a manifest as the dashboard would, bumping the revision (the API serves it at once). */
      publishManifest: async (slug: string, manifest: Record<string, unknown>) => {
        const p = await projectBySlug(slug);
        const { data: cur, error: rErr } = await ops.from('manifests').select('revision').eq('project_id', p.id).single();
        if (rErr) fail('read the manifest', rErr);
        const revision = (cur as { revision: number }).revision + 1;
        const { error } = await ops
          .from('manifests')
          .update({ manifest: { ...manifest, app: slug, manifestVersion: revision, publishedAt: new Date().toISOString() }, revision, updated_at: new Date().toISOString(), updated_by: userId })
          .eq('project_id', p.id);
        if (error) fail('publish the manifest', error);
        return revision;
      },
      /** The report whose message is exactly this text, with its stored files. */
      reportByMessage: async (slug: string, message: string): Promise<ReportInfo | null> => {
        const p = await projectBySlug(slug);
        const { data, error } = await ops.from('reports').select('id, status, attachments').eq('project_id', p.id).eq('message', message).maybeSingle();
        if (error) fail('find the report', error);
        if (!data) return null;
        const r = data as { id: string; status: string; attachments: unknown[] };
        const { data: files } = await admin.storage.from(BUCKET).list(`${p.id}/${r.id}`, { limit: 100 });
        return { id: r.id, status: r.status, attachments: Array.isArray(r.attachments) ? r.attachments.length : 0, storedObjects: files?.length ?? 0 };
      },
      /** Put the e2e account on a plan without Stripe (the teardown puts it back on Free). */
      setPlan: async (plan: 'free' | 'pro') => {
        const account = await accountRow();
        if (!account) throw new Error('the e2e user has no account row');
        const { error } = await ops.from('accounts').update({ plan, updated_at: new Date().toISOString() }).eq('id', account.id);
        if (error) fail('set the plan', error);
      },
      /** A team reply on a report, as the dashboard's reply box writes it. */
      replyAsTeam: async (slug: string, reportId: string, body: string) => {
        const p = await projectBySlug(slug);
        const { error } = await ops.from('messages').insert({ project_id: p.id, report_id: reportId, author: 'team', author_user: userId, body });
        if (error) fail('reply', error);
      },
      /** The project count of the e2e user (the Free limit is one). */
      projectCount: async () => (await memberProjects()).length,
    };

    const after = await cleanup();
    console.log(`[platform] teardown: deleted ${after.projects.length} project(s) (${after.projects.join(', ') || 'none'}), ${after.objects} storage file(s), ${after.customers} Stripe test customer(s); account back on Free`);
  },
});
