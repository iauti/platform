/** React bindings: one provider, small hooks that re-render only on the value they read. */
import { Component, createContext, useContext, useEffect, useRef, useSyncExternalStore, type ErrorInfo, type ReactNode } from 'react';
import type {
  PlatformBase,
  FeedbackApi,
  FeedbackConfig,
  FeedbackPrompt,
  FeedbackTrigger,
  FeedbackTriggerSwitch,
  Notice,
  NoticesApi,
  Store,
  Thread,
  UpdatesApi,
  UpdateState,
} from '@iauti/platform';

type AnyOps = PlatformBase & Partial<{ updates: UpdatesApi; notices: NoticesApi; feedback: FeedbackApi }>;

const Context = createContext<AnyOps | null>(null);

/** The provider's context: for hooks that also work without a provider (`useFeedbackEntry`). */
export const PlatformContext = Context;

export function PlatformProvider({ ops, children }: { ops: AnyOps; children: ReactNode }) {
  return <Context.Provider value={ops}>{children}</Context.Provider>;
}

export function usePlatform<T extends AnyOps = AnyOps>(): T {
  const ops = useContext(Context);
  if (!ops) throw new Error('usePlatform: wrap the app in <PlatformProvider ops={…}>.');
  return ops as T;
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

const NONE: Store<never> = { get: () => undefined as never, subscribe: () => () => {} };

function need<K extends 'updates' | 'notices' | 'feedback'>(ops: AnyOps, key: K): NonNullable<AnyOps[K]> {
  const api = ops[key];
  if (!api) throw new Error(`IAUTI Platform: add .with(${key}()) to use this hook.`);
  return api as NonNullable<AnyOps[K]>;
}

/** The current update decision. Re-renders when it changes. */
export function useUpdate(): UpdateState & { dismiss(): Promise<void>; openStore(): Promise<void>; text: ReturnType<UpdatesApi['text']> } {
  const updates = need(usePlatform(), 'updates');
  const state = useStore(updates.state$);
  return { ...state, dismiss: updates.dismiss, openStore: updates.openStore, text: updates.text() };
}

export function useNotices(): { notices: Notice[]; dismiss(id: string): Promise<void>; text: NoticesApi['text'] } {
  const notices = need(usePlatform(), 'notices');
  return { notices: useStore(notices.active$), dismiss: notices.dismiss, text: notices.text };
}

export function useFeedbackConfig(): FeedbackConfig {
  return useStore(need(usePlatform(), 'feedback').config$);
}

export function usePendingReports(): number {
  return useStore(need(usePlatform(), 'feedback').pending$);
}

export function useThreads(): Thread[] {
  const ops = usePlatform();
  return useStore(ops.feedback?.threads$ ?? (NONE as Store<Thread[]>)) ?? [];
}

/** Calls `onShake` when the manifest turns shake-to-report on. */
export function useShakeToReport(onShake: () => void) {
  const feedback = need(usePlatform(), 'feedback');
  useEffect(() => feedback.onShake(onShake), [feedback, onShake]);
}

/** The current feedback prompt (after a shake or an error), or null. */
export function useFeedbackPrompt(): FeedbackPrompt | null {
  return useStore(need(usePlatform(), 'feedback').prompt$);
}

/**
 * The user's own trigger switches ("Shake to report a bug") for your feedback form: one per trigger
 * the manifest turns on with `userCanDisable`. `set` keeps the choice on the device.
 */
export function useFeedbackSwitches(): {
  switches: FeedbackTriggerSwitch[];
  set(trigger: FeedbackTrigger, on: boolean): Promise<void>;
} {
  const feedback = need(usePlatform(), 'feedback');
  return { switches: useStore(feedback.switches$), set: feedback.setTriggerEnabled };
}

/** Prompts already handed to an `open` callback, so a remount does not open the form twice. */
const opened = new WeakSet<FeedbackPrompt>();

/**
 * Calls `open(prompt)` once for each shake, screenshot or error prompt (manifest
 * `feedback.triggers`). For `action: 'ask'` show your question first ("Something went wrong. Tell
 * us what happened?" for `trigger: 'error'`); for `action: 'form'` open the form straight away,
 * starting on `prompt.kind` and with `prompt.screenshot` pre-attached (removable). Call
 * `ops.feedback.dismissPrompt()` when the user says no or closes it.
 * Use it instead of `useShakeToReport`, not with it, or a shake opens the form twice.
 */
export function useFeedbackTrigger(open: (prompt: FeedbackPrompt) => void) {
  const feedback = need(usePlatform(), 'feedback');
  const latest = useRef(open);
  latest.current = open;
  useEffect(() => {
    const handle = (prompt: FeedbackPrompt | null) => {
      if (!prompt || opened.has(prompt)) return;
      opened.add(prompt);
      latest.current(prompt);
    };
    const off = feedback.prompt$.subscribe(handle);
    handle(feedback.prompt$.get());
    return off;
  }, [feedback]);
}

export interface PlatformErrorBoundaryProps {
  children?: ReactNode;
  /** What to render after a render error. `reset` renders the children again. */
  fallback: ReactNode | ((props: { error: unknown; reset(): void }) => ReactNode);
  /** Label for the report context (`error.source`). Default `boundary`. */
  source?: string;
  /** Called with the error as well, e.g. to send it to Sentry first and pass its event id back. */
  onError?(error: unknown, info: ErrorInfo): { eventId?: string } | void;
}

/**
 * An error boundary that calls `ops.feedback.reportError` (an error prompt when the manifest sets
 * `feedback.onError`) and renders `fallback`. Only the error's type reaches the report.
 */
export class PlatformErrorBoundary extends Component<PlatformErrorBoundaryProps, { error: unknown; failed: boolean }> {
  static override contextType = Context;
  override state = { error: null as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    let eventId: string | undefined;
    try {
      eventId = this.props.onError?.(error, info)?.eventId;
    } catch {
      /* the app's handler must not break the fallback */
    }
    // No `declare context` field: Metro's Babel preset rejects `declare` (see test/babel.test.ts).
    (this.context as AnyOps | null)?.feedback?.reportError(error, { source: this.props.source ?? 'boundary', ...(eventId ? { eventId } : {}) });
  }

  reset = () => this.setState({ error: null, failed: false });

  override render() {
    if (!this.state.failed) return this.props.children;
    const { fallback } = this.props;
    return typeof fallback === 'function' ? fallback({ error: this.state.error, reset: this.reset }) : fallback;
  }
}
