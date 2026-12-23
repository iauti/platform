import { OWNER_TOPICS, PREFERENCE_LABELS, PREFERENCE_TOPICS, preferencesOf, type Preferences } from '@iauti/platform-notifications';

export { PREFERENCE_LABELS, PREFERENCE_TOPICS, preferencesOf, type Preferences };

type Topic = keyof Preferences;

/** The toggles a member sees: owner-only topics (install-limit warnings) for the account owner only. */
export const shownTopics = (owner: boolean): Topic[] => PREFERENCE_TOPICS.filter((t) => owner || !OWNER_TOPICS.includes(t));

/**
 * Checkboxes post only when ticked: every shown topic is present, ticked or not. The form lists
 * what it showed in `topics`, so a topic it did not show keeps its saved value.
 */
export function preferencesFromForm(form: FormData): Partial<Preferences> {
  const listed = String(form.get('topics') ?? '').split(',').filter((t): t is Topic => (PREFERENCE_TOPICS as string[]).includes(t));
  const topics = listed.length ? listed : shownTopics(false);
  return Object.fromEntries(topics.map((t) => [t, form.get(t) === 'on'])) as Partial<Preferences>;
}

export const preferenceOptions = (owner = false) => shownTopics(owner).map((id) => ({ id, ...PREFERENCE_LABELS[id] }));

type Result = { data?: unknown[] | null; error: unknown };
/** The query-builder calls savePreferencesRow uses (a Supabase client satisfies it). */
export type PreferencesTable = {
  update(values: object): { eq(c: string, v: string): { eq(c: string, v: string): { select(c: string): PromiseLike<Result> } } };
  insert(values: object): PromiseLike<Result>;
};

/**
 * Update the member's row, insert it when there is none (topics left out take the column default,
 * on). Not an upsert: ON CONFLICT DO UPDATE also sets project_id and user_id, and members may
 * update only the toggles and updated_at.
 */
export async function savePreferencesRow(table: PreferencesTable, project: string, user: string, prefs: Partial<Preferences>, now = new Date()) {
  const values = { ...prefs, updated_at: now.toISOString() };
  const updated = await table.update(values).eq('project_id', project).eq('user_id', user).select('project_id');
  if (updated.error || updated.data?.length) return { error: updated.error ?? null };
  const inserted = await table.insert({ project_id: project, user_id: user, ...values });
  return { error: inserted.error ?? null };
}
