import { PREFERENCE_LABELS, PREFERENCE_TOPICS, preferencesOf, type Preferences } from '@iauti/platform-notifications';

export { PREFERENCE_LABELS, PREFERENCE_TOPICS, preferencesOf, type Preferences };

/** Checkboxes post only when ticked: every topic is present, ticked or not. */
export function preferencesFromForm(form: FormData): Preferences {
  return Object.fromEntries(PREFERENCE_TOPICS.map((t) => [t, form.get(t) === 'on'])) as unknown as Preferences;
}

export const preferenceOptions = () => PREFERENCE_TOPICS.map((id) => ({ id, ...PREFERENCE_LABELS[id] }));

type Result = { data?: unknown[] | null; error: unknown };
/** The query-builder calls savePreferencesRow uses (a Supabase client satisfies it). */
export type PreferencesTable = {
  update(values: object): { eq(c: string, v: string): { eq(c: string, v: string): { select(c: string): PromiseLike<Result> } } };
  insert(values: object): PromiseLike<Result>;
};

/**
 * Update the member's row, insert it when there is none. Not an upsert: ON CONFLICT DO UPDATE also
 * sets project_id and user_id, and members may update only feedback, replies and updated_at.
 */
export async function savePreferencesRow(table: PreferencesTable, project: string, user: string, prefs: Preferences, now = new Date()) {
  const values = { ...prefs, updated_at: now.toISOString() };
  const updated = await table.update(values).eq('project_id', project).eq('user_id', user).select('project_id');
  if (updated.error || updated.data?.length) return { error: updated.error ?? null };
  const inserted = await table.insert({ project_id: project, user_id: user, ...values });
  return { error: inserted.error ?? null };
}
