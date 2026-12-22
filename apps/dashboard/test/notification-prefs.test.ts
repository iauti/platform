import { describe, expect, it } from 'vitest';
import { preferenceOptions, preferencesFromForm, preferencesOf } from '../src/lib/notification-prefs';

describe('notification preferences', () => {
  it('a missing checkbox is off, a ticked one on', () => {
    const form = new FormData();
    form.set('replies', 'on');
    expect(preferencesFromForm(form)).toEqual({ feedback: false, replies: true });
  });
  it('no saved row means everything on', () => {
    expect(preferencesOf(null)).toEqual({ feedback: true, replies: true });
  });
  it('lists the toggles with labels', () => {
    expect(preferenceOptions().map((o) => o.id)).toEqual(['feedback', 'replies']);
    expect(preferenceOptions()[0]!.label).toBe('New feedback');
  });
});
