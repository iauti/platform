import 'server-only';
import type { PlatformClient } from './supabase/server';
import { compareVersions, latestByPlatform } from './versions';

export const OUTDATED_COLUMNS = [
  'platform', 'app_version', 'latest', 'build', 'install_id', 'user_id', 'push_token',
  'update_outcome', 'update_target', 'os_version', 'locale', 'region', 'last_seen_at',
] as const;

/**
 * Installs seen in the window that run a version below their platform's latest and can be
 * reached (they have a user id or a push token). Reads in pages of 1000 (PostgREST's cap).
 */
export async function outdatedInstalls(
  supabase: PlatformClient,
  projectId: string,
  opts: { days: number; platform: string; manifest: unknown },
) {
  const since = new Date(Date.now() - opts.days * 86_400_000).toISOString();
  const { data: breakdown, error: bErr } = await supabase.rpc('version_breakdown', { p_project: projectId, p_days: opts.days });
  if (bErr) throw new Error(bErr.message);
  const latest = latestByPlatform(opts.manifest, breakdown ?? []);

  const rows: Record<(typeof OUTDATED_COLUMNS)[number], string | number | null>[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    let q = supabase
      .from('installs')
      .select('platform, app_version, build, install_id, user_id, push_token, update_outcome, update_target, os_version, locale, region, last_seen_at')
      .eq('project_id', projectId)
      .gt('last_seen_at', since)
      .or('user_id.not.is.null,push_token.not.is.null')
      .order('last_seen_at', { ascending: false })
      .range(from, from + page - 1);
    if (opts.platform !== 'all') q = q.eq('platform', opts.platform);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const target = latest[r.platform]?.version;
      if (target && compareVersions(r.app_version, target) < 0) rows.push({ ...r, latest: target });
    }
    if (!data || data.length < page) break;
  }
  return rows;
}
