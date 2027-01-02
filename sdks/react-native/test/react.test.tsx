import { StrictMode, type ReactElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bundledConfig,
  createPlatform,
  definePlugin,
  feedback,
  memorySink,
  memoryStorage,
  notices,
  updates,
  type FeedbackPrompt,
  type Thread,
} from '@iauti/platform';
import { useFeedbackThread } from '../src/headless';
import { reactNativePlatform } from '../src/platform';
import {
  PlatformErrorBoundary,
  PlatformProvider,
  useFeedbackPrompt,
  useFeedbackSwitches,
  useFeedbackTrigger,
  useNotices,
  usePlatform,
  useShakeToReport,
  useThreads,
  useUpdate,
  type AnyPlatform,
  type PlatformErrorFallbackProps,
} from '../src/react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const shakes = new Set<() => void>();
const shake = () => act(() => [...shakes].forEach((l) => l()));

async function started(feedbackSettings: Record<string, unknown>, onError = vi.fn()) {
  const sink = memorySink();
  const storage = new Map<string, string>();
  const ops = createPlatform({ app: 'rn', onError })
    .use(
      definePlugin({
        name: 'device',
        provides: {
          platform: {
            info: () => ({ platform: 'ios', version: '1.0.0' }),
            storage: { get: (k) => storage.get(k) ?? null, set: (k, v) => void storage.set(k, v), remove: (k) => void storage.delete(k) },
            onShake: (l) => {
              shakes.add(l);
              return () => shakes.delete(l);
            },
          },
        },
      }),
    )
    .use(bundledConfig({ schemaVersion: 1, feedback: feedbackSettings }))
    .use(sink)
    .with(feedback());
  await ops.start();
  return { ops, sink, onError };
}

const mounted: ReactTestRenderer[] = [];
function mount(ui: ReactElement): ReactTestRenderer {
  let root!: ReactTestRenderer;
  act(() => {
    root = create(ui);
  });
  mounted.push(root);
  return root;
}
const unmount = (root: ReactTestRenderer) => act(() => root.unmount());

/** Runs `hook` in a component inside the provider; `values` has what each render returned. */
function renderHook<T>(ops: AnyPlatform, hook: () => T) {
  const values: T[] = [];
  function Probe() {
    values.push(hook());
    return null;
  }
  const ui = () => (
    <PlatformProvider ops={ops}>
      <Probe />
    </PlatformProvider>
  );
  const root = mount(ui());
  return { values, last: () => values.at(-1)!, rerender: () => act(() => root.update(ui())), unmount: () => unmount(root) };
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {})); // React logs caught render errors
afterEach(() => {
  for (const root of mounted.splice(0)) unmount(root);
  shakes.clear();
  vi.restoreAllMocks();
});

describe('usePlatform', () => {
  it('throws without a provider', () => {
    function Probe() {
      usePlatform();
      return null;
    }
    expect(() => mount(<Probe />)).toThrow(/PlatformProvider/);
  });

  it('a hook whose module is missing names the fix', () => {
    const ops = createPlatform({ app: 'rn' });
    const thread: Thread = { token: 't', reportId: 'r', createdAt: 0, unread: 0 };
    expect(() => renderHook(ops, useUpdate)).toThrow(/\.with\(updates\(\)\)/);
    expect(() => renderHook(ops, () => useFeedbackThread(thread))).toThrow(/\.with\(feedback\(\)\)/);
  });
});

describe('useUpdate and useNotices', () => {
  it('render the decision and the notices, and again when they change', async () => {
    const ops = createPlatform({ app: 'rn', onError: () => {} })
      .use(definePlugin({ name: 'device', provides: { platform: { info: () => ({ platform: 'ios', version: '1.0.0', locale: 'en' }), storage: memoryStorage() } } }))
      .use(
        bundledConfig({
          schemaVersion: 1,
          platforms: { ios: { latest: '2.0.0', message: { en: { title: 'New version' } } } },
          notices: [{ id: 'n1', text: { en: { title: 'Maintenance' } } }],
        }),
      )
      .with(updates())
      .with(notices());
    const update = renderHook(ops, useUpdate);
    const list = renderHook(ops, useNotices);
    expect(update.last()).toMatchObject({ outcome: 'none', visible: false });
    await act(async () => void (await ops.start()));
    expect(update.last()).toMatchObject({ outcome: 'recommended', visible: true, text: { title: 'New version' } });
    const { notices: shown, getText, dismiss } = list.last();
    expect(shown.map(getText)).toEqual([{ title: 'Maintenance' }]);
    await act(async () => {
      await update.last().dismiss();
      await dismiss('n1');
    });
    expect(update.last().visible).toBe(false);
    expect(list.last().notices).toEqual([]);
  });
});

describe('useThreads', () => {
  it('keeps one empty array without the feedback module', () => {
    const hook = renderHook(createPlatform({ app: 'rn' }), useThreads);
    hook.rerender();
    expect(hook.values.length).toBeGreaterThan(1);
    expect(new Set(hook.values).size).toBe(1);
    expect(hook.last()).toEqual([]);
  });
});

describe('useShakeToReport', () => {
  it('calls once per shake when an inline callback renders again, with the newest callback', async () => {
    const listeners = new Set<(a: { x: number; y: number; z: number }) => void>();
    let subscriptions = 0;
    const Accelerometer = {
      setUpdateInterval: () => {},
      addListener: (l: (a: { x: number; y: number; z: number }) => void) => {
        subscriptions++;
        listeners.add(l);
        return { remove: () => void listeners.delete(l) };
      },
    };
    const ops = createPlatform({ app: 'rn', onError: () => {} })
      .use(reactNativePlatform({ storage: memoryStorage(), modules: { sensors: { Accelerometer } } }))
      .use(bundledConfig({ schemaVersion: 1, feedback: { shake: true } }))
      .use(memorySink())
      .with(feedback());
    await ops.start();
    const calls: number[] = [];
    let renders = 0;
    const hook = renderHook(ops, () => {
      const render = ++renders;
      useShakeToReport(() => void calls.push(render));
    });
    hook.rerender();
    const newest = renders;
    // One shake is several samples over the threshold; the app renders after each.
    for (let i = 0; i < 5; i++) {
      for (const l of [...listeners]) l({ x: 3, y: 0, z: 0 });
      hook.rerender();
    }
    expect(calls).toEqual([newest]);
    expect(subscriptions).toBe(1);
    hook.unmount();
    expect(listeners.size).toBe(0);
  });
});

describe('useFeedbackTrigger', () => {
  it('opens the form once per error prompt', async () => {
    const { ops } = await started({ onError: true });
    const open = vi.fn<(p: FeedbackPrompt) => void>();
    const first = renderHook(ops, () => {
      useFeedbackTrigger(open);
      return useFeedbackPrompt();
    });
    act(() => void ops.feedback.reportError(new TypeError('x'), { eventId: 'evt-1' }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0]![0]).toMatchObject({ trigger: 'error', errorName: 'TypeError', eventId: 'evt-1' });
    expect(first.last()).toMatchObject({ trigger: 'error' });
    // A remount sees the same prompt and does not open it again.
    first.unmount();
    renderHook(ops, () => useFeedbackTrigger(open));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens the form on a shake, once in StrictMode, and stops listening on unmount', async () => {
    const { ops } = await started({ shake: true });
    const open = vi.fn();
    function Probe() {
      useFeedbackTrigger((prompt) => open(prompt));
      return null;
    }
    const root = mount(
      <StrictMode>
        <PlatformProvider ops={ops}>
          <Probe />
        </PlatformProvider>
      </StrictMode>,
    );
    expect(shakes.size).toBe(1);
    shake();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'shake' }));
    unmount(root);
    expect(shakes.size).toBe(0);
  });

  it('opens nothing when the manifest leaves onError off', async () => {
    const { ops } = await started({});
    const open = vi.fn();
    const hook = renderHook(ops, () => {
      useFeedbackTrigger(open);
      return useFeedbackPrompt();
    });
    expect(ops.feedback.reportError(new Error('x'))).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(hook.last()).toBeNull();
  });
});

describe('PlatformErrorBoundary', () => {
  let broken: Error | null = null;
  function App() {
    if (broken) throw broken;
    return 'app';
  }
  afterEach(() => {
    broken = null;
  });

  it('reports the error and renders the fallback, then resets', async () => {
    const { ops, sink } = await started({ onError: true });
    let shown: PlatformErrorFallbackProps | undefined;
    const fallback = (props: PlatformErrorFallbackProps) => {
      shown = props;
      return 'Oops';
    };
    broken = new RangeError('secret message');
    const root = mount(
      <PlatformProvider ops={ops}>
        <PlatformErrorBoundary fallback={fallback} onError={() => ({ eventId: 'evt-7' })}>
          <App />
        </PlatformErrorBoundary>
      </PlatformProvider>,
    );
    expect(root.toJSON()).toBe('Oops');
    expect(shown?.error).toBe(broken);
    expect(ops.feedback.prompt$.get()).toMatchObject({ trigger: 'error', errorName: 'RangeError', eventId: 'evt-7', source: 'boundary' });
    await ops.feedback.submit({ message: 'It crashed' });
    expect(sink.reports[0]?.context).toEqual({ trigger: 'error', 'error.name': 'RangeError', 'error.source': 'boundary', 'sentry.event': 'evt-7' });
    expect(JSON.stringify(sink.reports)).not.toContain('secret message');
    broken = null;
    act(() => shown?.reset());
    expect(root.toJSON()).toBe('app');
  });

  it("keeps the fallback and tells the client when the app's onError throws", async () => {
    const { ops, onError } = await started({ onError: true });
    const thrown = new Error('handler');
    broken = new Error('x');
    const root = mount(
      <PlatformProvider ops={ops}>
        <PlatformErrorBoundary
          fallback="Oops"
          onError={() => {
            throw thrown;
          }}
        >
          <App />
        </PlatformErrorBoundary>
      </PlatformProvider>,
    );
    expect(root.toJSON()).toBe('Oops');
    expect(onError).toHaveBeenCalledWith({ where: 'PlatformErrorBoundary.onError', error: thrown });
    expect(ops.feedback.prompt$.get()).toMatchObject({ trigger: 'error' });
  });

  it('renders a plain fallback without a platform', () => {
    broken = new Error('x');
    const root = mount(
      <PlatformErrorBoundary fallback="Oops">
        <App />
      </PlatformErrorBoundary>,
    );
    expect(root.toJSON()).toBe('Oops');
  });
});

describe('useFeedbackSwitches', () => {
  it('lists the switches the manifest allows and turns a trigger off for this device', async () => {
    const { ops } = await started({ triggers: { shake: { action: 'form', userCanDisable: true }, error: { action: 'ask' } } });
    const open = vi.fn();
    const hook = renderHook(ops, () => {
      useFeedbackTrigger(open);
      return useFeedbackSwitches();
    });
    expect(hook.last().switches).toEqual([{ trigger: 'shake', on: true }]);
    await act(() => hook.last().set('shake', false));
    expect(hook.last().switches).toEqual([{ trigger: 'shake', on: false }]);
    expect(shakes.size).toBe(0);
    expect(ops.feedback.triggerEnabled('shake')).toBe(false);
    await act(() => hook.last().set('shake', true));
    shake();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'shake', action: 'form' }));
  });
});
