import { describe, expect, it } from 'vitest';
import { preferenceOptions, preferencesFromForm, preferencesOf, savePreferencesRow } from '../src/lib/notification-prefs';

describe('notification preferences', () => {
  it('a missing checkbox is off, a ticked one on', () => {
    const form = new FormData();
    form.set('replies', 'on');
    expect(preferencesFromForm(form)).toEqual({ feedback: false, replies: true });
  });
  it('only the topics the form showed are saved', () => {
    const owner = new FormData();
    owner.set('topics', 'feedback,replies,usage');
    owner.set('feedback', 'on');
    expect(preferencesFromForm(owner)).toEqual({ feedback: true, replies: false, usage: false });
    const member = new FormData();
    member.set('topics', 'feedback,replies,bogus');
    expect(preferencesFromForm(member)).toEqual({ feedback: false, replies: false });
  });
  it('no saved row means everything on', () => {
    expect(preferencesOf(null)).toEqual({ feedback: true, replies: true, usage: true });
  });
  it('lists the toggles with labels; install-limit warnings for the owner only', () => {
    expect(preferenceOptions().map((o) => o.id)).toEqual(['feedback', 'replies']);
    expect(preferenceOptions(true).map((o) => o.id)).toEqual(['feedback', 'replies', 'usage']);
    expect(preferenceOptions()[0]!.label).toBe('New feedback');
  });

  describe('saving', () => {
    const fake = (existing: boolean) => {
      const calls: { op: string; values: Record<string, unknown> }[] = [];
      const table = {
        update(values: Record<string, unknown>) {
          calls.push({ op: 'update', values });
          return { eq: () => ({ eq: () => ({ select: async () => ({ data: existing ? [{ project_id: 'p' }] : [], error: null }) }) }) };
        },
        async insert(values: Record<string, unknown>) {
          calls.push({ op: 'insert', values });
          return { error: null };
        },
      };
      return { table, calls };
    };
    const now = new Date('2026-12-22T10:00:00Z');
    it('updates only the toggles of an existing row (members may not update its keys)', async () => {
      const { table, calls } = fake(true);
      expect(await savePreferencesRow(table, 'p', 'u', { feedback: true, replies: false }, now)).toEqual({ error: null });
      expect(calls).toEqual([{ op: 'update', values: { feedback: true, replies: false, updated_at: now.toISOString() } }]);
    });
    it('inserts the row the first time', async () => {
      const { table, calls } = fake(false);
      await savePreferencesRow(table, 'p', 'u', { feedback: false, replies: true }, now);
      expect(calls.map((c) => c.op)).toEqual(['update', 'insert']);
      expect(calls[1]!.values).toEqual({ project_id: 'p', user_id: 'u', feedback: false, replies: true, updated_at: now.toISOString() });
    });
  });
});
