'use server';
import { revalidateLocalized } from '@/i18n/server';
import { getLocale } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import {
  audienceFromForm,
  autoSettingsFromForm,
  callPush,
  countOf,
  isProviderName,
  messageFromForm,
  providerConfigFromForm,
  pushDbError,
  pushErrorMessage,
  summaryLine,
  type AudienceCount,
  type Via,
} from '@/lib/push';
import { supabaseEnv } from '@/lib/supabase/env';
import { supabaseServer } from '@/lib/supabase/server';

/** The signed-in user's access token, forwarded to the edge function (which verifies it). */
async function session() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  const { url: supabaseUrl, key } = supabaseEnv();
  return { supabaseUrl, anonKey: key, accessToken: data.session.access_token };
}

export type ProviderState = { error: string | null; saved: string | null; signingSecret: string | null };

/** Credentials go to the push function, which checks them, seals them and stores them. They never come back. */
export async function saveProvider(_: ProviderState, form: FormData): Promise<ProviderState> {
  const project = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const provider = form.get('provider');
  if (!isProviderName(provider)) return { error: 'Pick a provider.', saved: null, signingSecret: null };
  const auth = await session();
  if (!auth) return { error: 'Sign in again.', saved: null, signingSecret: null };
  const result = await callPush<{ summary?: Record<string, unknown>; signingSecret?: string }>('providers', { projectId: project, provider, config: providerConfigFromForm(provider, form) }, auth);
  if (!result.ok) return { error: result.error, saved: null, signingSecret: null };
  revalidateLocalized(`/p/${slug}/push`);
  return { error: null, saved: summaryLine(provider, result.data.summary), signingSecret: typeof result.data.signingSecret === 'string' ? result.data.signingSecret : null };
}

export async function removeProvider(form: FormData) {
  const slug = String(form.get('slug') ?? '');
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('push_remove_provider', { p_project: String(form.get('project') ?? ''), p_provider: String(form.get('provider') ?? '') });
  if (error) localRedirect({ locale: await getLocale(), href: `/p/${slug}/push?push_error=${encodeURIComponent(pushDbError(error) ?? 'Not removed.')}#providers` });
  revalidateLocalized(`/p/${slug}/push`);
}

export type CountState = { error: string | null; count: AudienceCount | null };

/** The dry run: how many installs the audience reaches now (nothing is sent). */
export async function countAudience(project: string, audience: unknown, via: Via): Promise<CountState> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('push_audience_count', { p_project: project, p_audience: audience as never, p_via: via });
  if (error) return { error: pushDbError(error), count: null };
  return { error: null, count: countOf(data) };
}

export type SendState = { error: string | null; result: { sent: number; failed: number; invalid: number; claimed: number; status: string; created: boolean } | null };

/** Sends once per idempotency key: a double click or a retry after a timeout does not send twice. */
export async function sendReminder(_: SendState, form: FormData): Promise<SendState> {
  const project = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const via = String(form.get('via') ?? '') as Via;
  const { message, problem } = messageFromForm(form);
  if (problem) return { error: pushErrorMessage('22023', problem), result: null };
  const auth = await session();
  if (!auth) return { error: 'Sign in again.', result: null };
  const result = await callPush<NonNullable<SendState['result']>>(
    'send',
    { projectId: project, idempotencyKey: String(form.get('idempotencyKey') ?? ''), via, audience: audienceFromForm(form), message },
    auth,
  );
  if (!result.ok) return { error: result.error, result: null };
  revalidateLocalized(`/p/${slug}/push`);
  const r = result.data;
  return { error: null, result: { sent: r.sent ?? 0, failed: r.failed ?? 0, invalid: r.invalid ?? 0, claimed: r.claimed ?? 0, status: String(r.status ?? ''), created: r.created !== false } };
}

export type AutoState = { error: string | null; saved: boolean };

export async function saveAutoSettings(_: AutoState, form: FormData): Promise<AutoState> {
  const project = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const s = autoSettingsFromForm(form);
  if (s.problem) return { error: s.problem, saved: false };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('push_save_settings', { p_project: project, p_new_version_days: s.newVersionDays, p_below_minimum_days: s.belowMinimumDays });
  if (error) return { error: pushDbError(error), saved: false };
  revalidateLocalized(`/p/${slug}/push`);
  return { error: null, saved: true };
}
