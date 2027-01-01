import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { bundledConfig, createPlatform, memoryPlatform, updates, type Manifest } from '@iauti/platform';
import { appearance, prefetched } from './react-native.mock';

// Components run outside a renderer: context is the client under test, state is kept per test.
const h = vi.hoisted(() => ({ ops: null as unknown, state: [] as unknown[], cursor: 0 }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useContext: () => h.ops,
    useSyncExternalStore: <T,>(_subscribe: unknown, get: () => T) => get(),
    useEffect: (effect: () => void) => void effect(),
    useState: <T,>(initial: T) => {
      const i = h.cursor++;
      if (!(i in h.state)) h.state[i] = initial;
      return [h.state[i] as T, (v: T) => void (h.state[i] = v)] as const;
    },
  };
});

const { UpdatePrompt, UpdatePromptView, updatePromptContent, updatePromptStrings, UPDATE_PROMPT_STRINGS, UPDATE_PROMPT_THEMES } = await import(
  '../src/update-prompt'
);

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const kids = (n: ReactNode): ReactNode[] => ([] as ReactNode[]).concat((n as El)?.props?.children ?? []).flat();
const all = (n: ReactNode): El[] => (typeof n === 'object' && n ? [n as El, ...kids(n).flatMap(all)] : []);
const byId = (n: ReactNode, id: string) => all(n).find((e) => e.props?.testID === id);
const text = (n: ReactNode): string => (typeof n === 'string' ? n : kids(n).map(text).join(''));

/** Renders UpdatePrompt once (state persists across calls within a test). */
const render = (props: Parameters<typeof UpdatePrompt>[0] = {}): ReactNode => {
  h.cursor = 0;
  let out: ReactNode = UpdatePrompt(props);
  // Expand the component elements it returns (UpdatePromptView) into host elements.
  while (out && typeof (out as El).type === 'function') out = ((out as El).type as (p: unknown) => ReactNode)((out as El).props);
  return out;
};

const manifest = (ios: Record<string, unknown>, rules: Manifest['rules'] = []): Manifest => ({ schemaVersion: 1, platforms: { ios }, rules });
async function start(m: Manifest, locale = 'en-US', version = '1.0.0') {
  const opened: string[] = [];
  const ops = createPlatform({ app: 'rn', onError: () => {} })
    .use(memoryPlatform({ platform: 'ios', version, locale }, { openUrl: async (u) => void opened.push(u) }))
    .use(bundledConfig(m))
    .with(updates());
  await ops.start();
  h.ops = ops;
  return { ops, opened };
}

beforeEach(() => {
  h.state = [];
  appearance.scheme = 'light';
});

describe('UpdatePrompt', () => {
  it('shows nothing when up to date', async () => {
    await start(manifest({ latest: '1.0.0' }));
    expect(render()).toBeNull();
  });

  it('recommended: a dismissible dialog; Later remembers the prompt', async () => {
    const { ops } = await start(manifest({ latest: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1' }));
    const modal = render() as El;
    expect(modal.type).toBe('Modal');
    expect(modal.props.transparent).toBe(true);
    expect(text(byId(modal, 'update-prompt-title'))).toBe('Update available');
    expect(byId(modal, 'update-prompt-title')!.props.accessibilityRole).toBe('header');
    const later = byId(modal, 'update-prompt-later')!;
    expect(later.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Later' });
    (later.props.onPress as () => void)();
    await vi.waitFor(() => expect(ops.updates.get().dismissed).toBe(true));
    expect(render()).toBeNull();
  });

  it('Android back on a recommended dialog counts as Later', async () => {
    const { ops } = await start(manifest({ latest: '2.0.0' }));
    ((render() as El).props.onRequestClose as () => void)();
    await vi.waitFor(() => expect(ops.updates.get().dismissed).toBe(true));
  });

  it('Update opens the store and hides the recommended prompt for this launch', async () => {
    const { opened } = await start(manifest({ latest: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1' }));
    const onUpdate = vi.fn();
    const update = byId(render({ onUpdate }), 'update-prompt-update')!;
    expect(update.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Update' });
    (update.props.onPress as () => void)();
    await vi.waitFor(() => expect(opened).toEqual(['https://apps.apple.com/app/id1']));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'recommended' }));
    expect(render()).toBeNull();
  });

  it('required and block: full screen, no Later, back does nothing', async () => {
    const { ops } = await start(manifest({ minimum: '1.5.0', latest: '2.0.0' }));
    const required = render() as El;
    expect(required.props).toMatchObject({ presentationStyle: 'fullScreen' });
    expect(required.props.transparent).toBeUndefined();
    expect(text(byId(required, 'update-prompt-title'))).toBe('Update required');
    expect(byId(required, 'update-prompt-later')).toBeUndefined();
    (required.props.onRequestClose as () => void)();
    expect(ops.updates.get().dismissed).toBe(false);

    await start(manifest({ latest: '1.0.0' }, [{ id: 'kill', when: { version: { eq: '1.0.0' } }, outcome: 'block' }]));
    const blocked = render() as El;
    expect(text(byId(blocked, 'update-prompt-title'))).toBe('This version no longer works');
    expect(byId(blocked, 'update-prompt-update')).toBeDefined();
    expect(byId(blocked, 'update-prompt-later')).toBeUndefined();
  });

  it('the manifest text wins, in the device language', async () => {
    await start(
      manifest({ latest: '2.0.0', format: 'markdown', message: { en: { title: 'New', body: 'Read **this**', action: 'Get it' }, de: { title: 'Neu', action: 'Holen' } } }),
      'de-AT',
    );
    const modal = render() as El;
    expect(text(byId(modal, 'update-prompt-title'))).toBe('Neu');
    expect(byId(modal, 'update-prompt-update')!.props.accessibilityLabel).toBe('Holen');
    expect(text(byId(modal, 'update-prompt-later'))).toBe('Später');
  });

  it('uses the SDK text in de, ro and ru, and your own strings over it', async () => {
    for (const [locale, title] of [['de-DE', 'Update verfügbar'], ['ro', 'Actualizare disponibilă'], ['ru-RU', 'Доступно обновление'], ['fr-FR', 'Update available']] as const) {
      h.state = [];
      await start(manifest({ latest: '2.0.0' }), locale);
      expect(text(byId(render(), 'update-prompt-title'))).toBe(title);
    }
    h.state = [];
    await start(manifest({ latest: '2.0.0' }));
    expect(text(byId(render({ strings: { recommendedTitle: 'Fresh build', later: '' } }), 'update-prompt-title'))).toBe('Fresh build');
    expect(text(byId(render({ strings: { later: '' } }), 'update-prompt-later'))).toBe('Later');
  });

  it('is themable and follows dark mode', async () => {
    await start(manifest({ latest: '2.0.0' }));
    const styleOf = (e: El | undefined) => Object.assign({}, ...([] as unknown[]).concat(e?.props.style).flat().filter(Boolean));
    appearance.scheme = 'dark';
    expect(styleOf(byId(render(), 'update-prompt')).backgroundColor).toBe(UPDATE_PROMPT_THEMES.dark.background);
    const themed = render({ theme: { background: '#fafafa' }, styles: { title: { fontSize: 30 } } });
    expect(styleOf(byId(themed, 'update-prompt')).backgroundColor).toBe('#fafafa');
    expect(styleOf(byId(themed, 'update-prompt-title')).fontSize).toBe(30);
  });

  it('needs the updates module', () => {
    h.ops = createPlatform({ app: 'rn' }).use(memoryPlatform({ platform: 'ios', version: '1.0.0' }));
    expect(() => render()).toThrow(/updates\(\)/);
  });
});

describe('UpdatePrompt image', () => {
  it("prefetches the manifest's image as soon as it is known", async () => {
    prefetched.length = 0;
    await start(manifest({ minimum: '2.0.0', image: 'https://cdn.example.com/u.png' }));
    render();
    expect(prefetched).toEqual(['https://cdn.example.com/u.png']);
  });
});

describe('updatePromptContent and the view', () => {
  const state = { outcome: 'recommended', reason: 'below_latest', dismissed: false, blocking: false, settled: true, visible: true } as const;
  it('nothing for none, notices and hidden prompts', () => {
    const en = UPDATE_PROMPT_STRINGS.en;
    expect(updatePromptContent({ ...state, outcome: 'none' }, undefined, en)).toBeNull();
    expect(updatePromptContent({ ...state, outcome: 'notice' }, undefined, en)).toBeNull();
    expect(updatePromptContent({ ...state, visible: false }, undefined, en)).toBeNull();
    expect(UpdatePromptView({ content: null, onUpdate() {}, onLater() {}, theme: UPDATE_PROMPT_THEMES.light })).toBeNull();
  });
  it('matches the native SDK strings', () => {
    expect(updatePromptStrings('ru')).toEqual({
      recommendedTitle: 'Доступно обновление',
      requiredTitle: 'Требуется обновление',
      blockedTitle: 'Эта версия больше не работает',
      recommendedBody: 'Доступна новая версия с последними исправлениями и улучшениями.',
      requiredBody: 'Эта версия больше не поддерживается. Обновите приложение, чтобы продолжить им пользоваться.',
      blockedBody: 'Эта версия больше не работает. Обновите приложение, чтобы продолжить.',
      update: 'Обновить',
      later: 'Позже',
    });
    expect(updatePromptStrings(undefined).update).toBe('Update');
  });
  it('explains with the SDK body when the manifest gives no title and no body (spec §6.0)', () => {
    const en = UPDATE_PROMPT_STRINGS.en;
    const required = updatePromptContent({ ...state, outcome: 'required' }, undefined, en);
    expect(required).toMatchObject({ title: en.requiredTitle, body: en.requiredBody, format: 'plain' });
    const titled = updatePromptContent({ ...state, outcome: 'required' }, { title: 'Please update' }, en);
    expect(titled?.title).toBe('Please update');
    expect(titled).not.toHaveProperty('body');
    const bodyOnly = updatePromptContent({ ...state, format: 'markdown' }, { body: '**Faster** sync' }, en);
    expect(bodyOnly).toMatchObject({ title: en.recommendedTitle, body: '**Faster** sync', format: 'markdown' });
  });
  it("shows the manifest's image, else the app's own (spec §6.0)", () => {
    const en = UPDATE_PROMPT_STRINGS.en;
    expect(updatePromptContent(state, undefined, en)).not.toHaveProperty('image');
    expect(updatePromptContent(state, undefined, en, 7)?.image).toBe(7);
    expect(updatePromptContent({ ...state, image: 'https://cdn.example.com/u.png' }, undefined, en, 7)?.image).toEqual({ uri: 'https://cdn.example.com/u.png' });
  });
});
