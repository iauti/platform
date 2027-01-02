import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bundledConfig, createPlatform, definePlugin, feedback, memorySink, notices, type Identity } from '@iauti/platform';
import { appStateListeners, opened } from './react-native.mock';

// Hooks run outside a renderer: state keeps its first value, effects run at once.
const h = vi.hoisted(() => ({ ops: null as unknown, cleanups: [] as (() => void)[] }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useContext: () => h.ops,
    useRef: <T,>(value: T) => ({ current: value }),
    useState: <T,>(init: T | (() => T)) => [typeof init === 'function' ? (init as () => T)() : init, () => {}],
    useCallback: <T,>(fn: T) => fn,
    useLayoutEffect: (effect: () => void) => effect(),
    useSyncExternalStore: <T,>(_subscribe: unknown, get: () => T) => get(),
    useEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect();
      if (cleanup) h.cleanups.push(cleanup);
    },
  };
});

const { startPlatform, useFeedbackEntry, useFeedbackPrompts, useNoticeOverlays, offeredScreenshot$ } = await import('../src');

const tick = () => new Promise((r) => setTimeout(r, 0));
const shakes = new Set<() => void>();

function device() {
  const storage = new Map<string, string>();
  return definePlugin({
    name: 'device',
    provides: {
      platform: {
        info: () => ({ platform: 'ios', version: '1.0.0' }),
        storage: { get: (k) => storage.get(k) ?? null, set: (k, v) => void storage.set(k, v), remove: (k) => void storage.delete(k) },
        captureScreen: async () => ({ filename: 'screen.png', contentType: 'image/png', data: 'aGk=' }),
        onShake: (l) => {
          shakes.add(l);
          return () => shakes.delete(l);
        },
      },
    },
  });
}

async function client(manifest: Record<string, unknown>) {
  const ops = createPlatform({ app: 'rn', onError: () => {} })
    .use(device())
    .use(bundledConfig({ schemaVersion: 1, ...manifest }))
    .use(memorySink())
    .with(feedback())
    .with(notices());
  await ops.start();
  h.ops = ops;
  return ops;
}

beforeEach(() => {
  for (const c of h.cleanups.splice(0)) c();
  shakes.clear();
  appStateListeners.clear();
  h.ops = null;
});

describe('startPlatform', () => {
  it('starts once, refreshes on foreground, syncs the push token, and stops', async () => {
    const calls: string[] = [];
    const identities: Identity[] = [];
    const ops = {
      start: async () => void calls.push('start'),
      refresh: async () => void calls.push('refresh'),
      identify: async (i: Identity) => void identities.push(i),
      feedback: { flush: async () => void calls.push('flush'), refreshThreads: async () => void calls.push('threads') },
    } as unknown as Parameters<typeof startPlatform>[0];
    const stop = startPlatform(ops, { push: { type: 'apns', current: () => 'tok' } });
    expect(startPlatform(ops)).toBe(stop);
    await tick();
    for (const l of appStateListeners) l('background');
    for (const l of appStateListeners) l('active');
    await tick();
    expect(calls).toEqual(['start', 'refresh', 'flush', 'threads']);
    expect(identities).toEqual([{ pushToken: 'tok', pushTokenType: 'apns' }]);
    stop();
    expect(appStateListeners.size).toBe(0);
  });

  it('leaves the manifest alone on foreground when told to, and survives a failing module', async () => {
    const calls: string[] = [];
    const ops = {
      start: () => Promise.reject(new Error('setup')),
      refresh: async () => void calls.push('refresh'),
      identify: async () => undefined,
      feedback: {
        flush: () => {
          throw new Error('boom');
        },
        refreshThreads: async () => void calls.push('threads'),
      },
    } as unknown as Parameters<typeof startPlatform>[0];
    startPlatform(ops, { refreshOnForeground: false });
    for (const l of appStateListeners) l('active');
    await tick();
    expect(calls).toEqual(['threads']);
  });
});

describe('useFeedbackEntry', () => {
  it('is unavailable without a provider and counts unread replies with one', async () => {
    expect(useFeedbackEntry()).toEqual({ available: false, unread: 0 });
    await client({ feedback: { enabled: true } });
    expect(useFeedbackEntry()).toEqual({ available: true, unread: 0 });
  });
});

describe('useFeedbackPrompts', () => {
  it('asks first for ask, captures the screen for offer, and dismisses on no', async () => {
    const ops = await client({ feedback: { triggers: { shake: { action: 'ask', screenshot: 'offer' } } } });
    const openForm = vi.fn();
    const answers = [false, true];
    const ask = vi.fn(async () => answers.shift() ?? false);
    useFeedbackPrompts({ isFormOpen: () => false, openForm, ask });
    for (const l of [...shakes]) l();
    await tick();
    await tick();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(openForm).not.toHaveBeenCalled();
    expect(ops.feedback.prompt$.get()).toBeNull();
    for (const l of [...shakes]) l();
    await tick();
    await tick();
    expect(openForm).toHaveBeenCalledTimes(1);
    expect(offeredScreenshot$.get()).toMatchObject({ filename: 'screen.png' });
  });

  it('does nothing while the form is open', async () => {
    await client({ feedback: { triggers: { shake: { action: 'form' } } } });
    const openForm = vi.fn();
    useFeedbackPrompts({ isFormOpen: () => true, openForm, ask: async () => true });
    for (const l of [...shakes]) l();
    await tick();
    expect(openForm).not.toHaveBeenCalled();
  });
});

describe('useNoticeOverlays', () => {
  it('splits banners from the sheet and only lets dismissible ones be dismissed', async () => {
    await client({
      notices: [
        { id: 'b1', style: 'banner', text: { en: { title: 'Hi' } }, url: 'https://example.com' },
        { id: 's1', style: 'sheet', dismissible: false, text: { en: { title: 'Read me' } } },
      ],
    });
    const { banners, sheet } = useNoticeOverlays();
    expect(banners.map((b) => b.notice.id)).toEqual(['b1']);
    expect(banners[0]?.text).toMatchObject({ title: 'Hi' });
    expect(typeof banners[0]?.dismiss).toBe('function');
    opened.length = 0;
    banners[0]?.open?.();
    await tick();
    expect(opened).toEqual(['https://example.com']);
    expect(sheet).toMatchObject({ dismissible: false });
    expect(sheet?.dismiss).toBeUndefined();
  });
});
