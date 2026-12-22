import { PREFERENCE_LABELS, PREFERENCE_TOPICS, preferencesOf, type Preferences } from '@iauti/platform-notifications';

export { PREFERENCE_LABELS, PREFERENCE_TOPICS, preferencesOf, type Preferences };

/** Checkboxes post only when ticked: every topic is present, ticked or not. */
export function preferencesFromForm(form: FormData): Preferences {
  return Object.fromEntries(PREFERENCE_TOPICS.map((t) => [t, form.get(t) === 'on'])) as unknown as Preferences;
}

export const preferenceOptions = () => PREFERENCE_TOPICS.map((id) => ({ id, ...PREFERENCE_LABELS[id] }));
