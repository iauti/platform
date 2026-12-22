'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import type { Json } from '@/lib/database.types';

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
  if (manifest.schemaVersion !== 1) return { ok: false, error: 'schemaVersion must be 1 (AppOps manifest v1).' };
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
  revalidatePath(`/p/${input.slug}`, 'layout');
  return { ok: true, revision: data };
}
