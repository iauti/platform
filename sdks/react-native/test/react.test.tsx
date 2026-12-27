import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bundledConfig, createPlatform, definePlugin, feedback, memorySink, type FeedbackPrompt } from '@iauti/platform';

// Hooks run outside a renderer: effects run at once, context is the client under test.
const h = vi.hoisted(() => ({ ops: null as unknown, cleanups: [] as (() => void)[] }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useContext: () => h.ops,
    useRef: <T,>(value: T) => ({ current: value }),
    useSyncExternalStore: <T,>(_subscribe: unknown, get: () => T) => get(),
    useEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect();
      if (cleanup) h.cleanups.push(cleanup);
    },
  };
});

const { PlatformErrorBoundary, useFeedbackPrompt, useFeedbackSwitches, useFeedbackTrigger } = await import('../src/react');

const shakes = new Set<() => void>();
async function started(feedbackSettings: Record<string, unknown>) {
  const sink = memorySink();
  const storage = new Map<string, string>();
  const ops = createPlatform({ app: 'rn', onError: () => {} })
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
  h.ops = ops;
  return { ops, sink };
}

beforeEach(() => {
  for (const c of h.cleanups.splice(0)) c();
  shakes.clear();
});

describe('useFeedbackTrigger', () => {
  it('opens the form once per error prompt', async () => {
    const { ops } = await started({ onError: true });
    const open = vi.fn<(p: FeedbackPrompt) => void>();
    useFeedbackTrigger(open);
    ops.feedback.reportError(new TypeError('x'), { eventId: 'evt-1' });
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0]![0]).toMatchObject({ trigger: 'error', errorName: 'TypeError', eventId: 'evt-1' });
    expect(useFeedbackPrompt()).toMatchObject({ trigger: 'error' });
    // A remount sees the same prompt and does not open it again.
    useFeedbackTrigger(open);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens the form on a shake and stops listening on unmount', async () => {
    await started({ shake: true });
    const open = vi.fn();
    useFeedbackTrigger(open);
    expect(shakes.size).toBe(1);
    for (const l of [...shakes]) l();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'shake' }));
    for (const c of h.cleanups.splice(0)) c();
    expect(shakes.size).toBe(0);
  });

  it('opens nothing when the manifest leaves onError off', async () => {
    const { ops } = await started({});
    const open = vi.fn();
    useFeedbackTrigger(open);
    expect(ops.feedback.reportError(new Error('x'))).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(useFeedbackPrompt()).toBeNull();
  });
});

describe('PlatformErrorBoundary', () => {
  it('reports the error and renders the fallback, then resets', async () => {
    const { ops, sink } = await started({ onError: true });
    const boundary = new PlatformErrorBoundary({ children: 'app', fallback: ({ reset }) => ({ type: 'Fallback', reset }) as never, onError: () => ({ eventId: 'evt-7' }) });
    boundary.context = ops;
    boundary.setState = (s) => void Object.assign(boundary.state, s);
    expect(boundary.render()).toBe('app');
    const error = new RangeError('secret message');
    Object.assign(boundary.state, PlatformErrorBoundary.getDerivedStateFromError(error));
    boundary.componentDidCatch(error, { componentStack: '' });
    const rendered = boundary.render() as unknown as { type: string; reset(): void };
    expect(rendered.type).toBe('Fallback');
    expect(ops.feedback.prompt$.get()).toMatchObject({ trigger: 'error', errorName: 'RangeError', eventId: 'evt-7', source: 'boundary' });
    await ops.feedback.submit({ message: 'It crashed' });
    expect(sink.reports[0]?.context).toEqual({ trigger: 'error', 'error.name': 'RangeError', 'error.source': 'boundary', 'sentry.event': 'evt-7' });
    expect(JSON.stringify(sink.reports)).not.toContain('secret message');
    rendered.reset();
    expect(boundary.render()).toBe('app');
  });

  it('renders a plain fallback without a platform', () => {
    const boundary = new PlatformErrorBoundary({ fallback: 'Oops' });
    boundary.context = null;
    Object.assign(boundary.state, PlatformErrorBoundary.getDerivedStateFromError(new Error('x')));
    boundary.componentDidCatch(new Error('x'), { componentStack: '' });
    expect(boundary.render()).toBe('Oops');
  });
});

describe('useFeedbackSwitches', () => {
  it("lists the switches the manifest allows and turns a trigger off for this device", async () => {
    const { ops } = await started({ triggers: { shake: { action: 'form', userCanDisable: true }, error: { action: 'ask' } } });
    expect(useFeedbackSwitches().switches).toEqual([{ trigger: 'shake', on: true }]);
    const open = vi.fn();
    useFeedbackTrigger(open);
    await useFeedbackSwitches().set('shake', false);
    expect(useFeedbackSwitches().switches).toEqual([{ trigger: 'shake', on: false }]);
    expect(shakes.size).toBe(0);
    expect(ops.feedback.triggerEnabled('shake')).toBe(false);
    await useFeedbackSwitches().set('shake', true);
    for (const l of [...shakes]) l();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'shake', action: 'form' }));
  });
});
