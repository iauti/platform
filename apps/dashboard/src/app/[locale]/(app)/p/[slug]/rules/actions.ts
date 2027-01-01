'use server';
import { revalidateLocalized } from '@/i18n/server';
import { supabaseServer } from '@/lib/supabase/server';
import type { Json } from '@/lib/database.types';
import { funnel } from '@/lib/observability';

export type PublishResult =
  | { ok: true; revision: number }
  | { ok: false; error: string; conflict?: { revision: number; updatedAt: string } };

const CONFLICT = 'someone published in the meantime';

export async function publishManifest(input: { project: string; slug: string; text: string; expectedRevision: number }): Promise<PublishResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.text);
  } catch (e) {
    return { ok: false, error: `Not valid JSON: ${(e as Error).message}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'The manifest must be a JSON object.' };
  const manifest = parsed as Record<string, unknown>;
  if (manifest.schemaVersion !== 1) return { ok: false, error: 'schemaVersion must be 1 (IAUTI Platform manifest v1).' };
  // Spec §1: manifestVersion increases on every publish. Keep it equal to the server revision.
  manifest.manifestVersion = input.expectedRevision + 1;
  manifest.publishedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('publish_manifest', {
    p_project: input.project,
    p_manifest: manifest as Json,
    p_expected_revision: input.expectedRevision,
  });
  if (error) {
    if (error.message.includes(CONFLICT)) {
      const { data: live } = await supabase.from('manifests').select('revision, updated_at').eq('project_id', input.project).maybeSingle();
      return {
        ok: false,
        error: 'Someone published a newer revision while you were editing.',
        ...(live ? { conflict: { revision: live.revision, updatedAt: live.updated_at } } : {}),
      };
    }
    return { ok: false, error: error.message };
  }
  funnel('rule_published', { revision: Number(data) || 0 });
  revalidateLocalized(`/p/${input.slug}`, 'layout');
  return { ok: true, revision: data };
}

export type StoreLookup =
  | { ok: true; name: string; version: string; minimumOs?: string; url: string; released?: string }
  | { ok: false; error: string };

/**
 * What the App Store serves now, from Apple's public lookup API. Used to fill "latest" so it never
 * points at a version people cannot download yet. Google Play has no public equivalent.
 */
export async function lookupAppStore(id: string): Promise<StoreLookup> {
  const n = id.replace(/^id/i, '').trim();
  if (!/^\d{6,12}$/.test(n)) return { ok: false, error: 'An App Store ID is 6–12 digits.' };
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${n}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, error: `App Store lookup failed (${res.status}).` };
    const body = (await res.json()) as { resultCount: number; results: { trackName: string; version: string; minimumOsVersion?: string; trackViewUrl: string; currentVersionReleaseDate?: string }[] };
    const app = body.results[0];
    if (!app) return { ok: false, error: 'No app with that ID in the US store (it may be unreleased or not sold there).' };
    return {
      ok: true,
      name: app.trackName,
      version: app.version,
      ...(app.minimumOsVersion ? { minimumOs: app.minimumOsVersion } : {}),
      url: `https://apps.apple.com/app/id${n}`,
      ...(app.currentVersionReleaseDate ? { released: app.currentVersionReleaseDate } : {}),
    };
  } catch (e) {
    return { ok: false, error: `App Store lookup failed: ${(e as Error).message}` };
  }
}
