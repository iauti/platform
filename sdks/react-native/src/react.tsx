/** React bindings: one provider, small hooks that re-render only on the value they read. */
import { Component, createContext, useContext, useEffect, useSyncExternalStore, type ErrorInfo, type ReactNode } from 'react';
import type {
  PlatformBase,
  FeedbackApi,
  FeedbackConfig,
  FeedbackPrompt,
  FeedbackTrigger,
  FeedbackTriggerSwitch,
  MessageText,
  Notice,
  NoticesApi,
  ReportErrorOptions,
  Store,
  Thread,
  UpdatesApi,
  UpdateState,
} from '@iauti/platform';
import { NO_THREADS, useLatest, useOptionalStore } from './internal';

/** The feature modules the hooks read, by the key `.with()` adds them under. */
export interface PlatformModules {
  updates: UpdatesApi;
  notices: NoticesApi;
  feedback: FeedbackApi;
}

/** Any client, with whichever modules it was built with. */
export type AnyPlatform = PlatformBase & Partial<PlatformModules>;

/**
 * Tell the hooks your client's type, once, next to where you create it. `usePlatform()` then
 * returns it, and `<PlatformProvider>` accepts only it:
 *
 * ```ts
 * declare module '@iauti/platform-react-native' {
 *   interface Register { ops: typeof ops }
 * }
 * ```
 */
export interface Register {}

/** The client type set in `Register`, or any client when none is. */
export type RegisteredPlatform = Register extends { ops: infer T extends AnyPlatform } ? T : AnyPlatform;

/** The provider's client: for hooks that also work without a provider (`useFeedbackEntry`). */
export const PlatformContext = createContext<AnyPlatform | null>(null);

export interface PlatformProviderProps {
  ops: RegisteredPlatform;
  children?: ReactNode;
}

export function PlatformProvider({ ops, children }: PlatformProviderProps) {
  return <PlatformContext.Provider value={ops}>{children}</PlatformContext.Provider>;
}

/** The provider's client, typed by `Register`. Throws without a provider. */
export function usePlatform(): RegisteredPlatform;
/** @deprecated `T` is not checked against the provider's client. Declare it once in `Register`. */
export function usePlatform<T extends AnyPlatform>(): T;
export function usePlatform(): AnyPlatform {
  const ops = useContext(PlatformContext);
  if (!ops) throw new Error('usePlatform: wrap the app in <PlatformProvider ops={…}>.');
  return ops;
}

/** One module of the provider's client. Throws, naming the fix, when the client was built without it. */
function usePlatformModule<K extends keyof PlatformModules>(key: K): NonNullable<AnyPlatform[K]> {
  const ops: AnyPlatform = usePlatform();
  const api = ops[key];
  if (!api) throw new Error(`IAUTI Platform: add .with(${key}()) to the client to use this.`);
  return api;
}

/** The updates module. Throws, naming the fix, when the client was built without it. */
export function useUpdatesModule(): UpdatesApi {
  return usePlatformModule('updates');
}

/** The notices module. Throws, naming the fix, when the client was built without it. */
export function useNoticesModule(): NoticesApi {
  return usePlatformModule('notices');
}

/** The feedback module. Throws, naming the fix, when the client was built without it. */
export function useFeedbackModule(): FeedbackApi {
  return usePlatformModule('feedback');
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/** What `useUpdate()` gives: the decision, its text in the device locale and the two answers. */
export interface UseUpdateResult extends UpdateState {
  text: MessageText | undefined;
  dismiss(): Promise<void>;
  openStore(): Promise<void>;
}

/** The current update decision. Re-renders when it changes. */
export function useUpdate(): UseUpdateResult {
  const updates = useUpdatesModule();
  const state = useStore(updates.state$);
  return { ...state, dismiss: updates.dismiss, openStore: updates.openStore, text: updates.text() };
}

/** What `useNotices()` gives. */
export interface UseNoticesResult {
  notices: Notice[];
  dismiss(id: string): Promise<void>;
  /** A notice's text in the device locale. */
  getText(notice: Notice): MessageText | undefined;
}

/** The notices to show now. Re-renders when they change. */
export function useNotices(): UseNoticesResult {
  const notices = useNoticesModule();
  return { notices: useStore(notices.active$), dismiss: notices.dismiss, getText: notices.text };
}

export function useFeedbackConfig(): FeedbackConfig {
  return useStore(useFeedbackModule().config$);
}

export function usePendingReports(): number {
  return useStore(useFeedbackModule().pending$);
}

/** The user's conversations with the team. Empty, not an error, when the client has no feedback module. */
export function useThreads(): Thread[] {
  const ops: AnyPlatform = usePlatform();
  return useOptionalStore(ops.feedback?.threads$, NO_THREADS);
}

/** Calls `onShake` when the manifest turns shake-to-report on. */
export function useShakeToReport(onShake: () => void): void {
  const feedback = useFeedbackModule();
  const latest = useLatest(onShake);
  // Subscribed once: a new subscription also restarts the sensor's debounce, and one shake would call twice.
  useEffect(() => feedback.onShake(() => latest.current()), [feedback, latest]);
}

/** The current feedback prompt (after a shake or an error), or null. */
export function useFeedbackPrompt(): FeedbackPrompt | null {
  return useStore(useFeedbackModule().prompt$);
}

/** What `useFeedbackSwitches()` gives. */
export interface UseFeedbackSwitchesResult {
  switches: FeedbackTriggerSwitch[];
  set(trigger: FeedbackTrigger, on: boolean): Promise<void>;
}

/**
 * The user's own trigger switches ("Shake to report a bug") for your feedback form: one per trigger
 * the manifest turns on with `userCanDisable`. `set` keeps the choice on the device.
 */
export function useFeedbackSwitches(): UseFeedbackSwitchesResult {
  const feedback = useFeedbackModule();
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
export function useFeedbackTrigger(open: (prompt: FeedbackPrompt) => void): void {
  const feedback = useFeedbackModule();
  const latest = useLatest(open);
  useEffect(() => {
    const handle = (prompt: FeedbackPrompt | null) => {
      if (!prompt || opened.has(prompt)) return;
      opened.add(prompt);
      latest.current(prompt);
    };
    const off = feedback.prompt$.subscribe(handle);
    handle(feedback.prompt$.get());
    return off;
  }, [feedback, latest]);
}

/** What a function `fallback` gets. */
export interface PlatformErrorFallbackProps {
  error: unknown;
  /** Renders the children again. */
  reset(): void;
}

export interface PlatformErrorBoundaryProps {
  children?: ReactNode;
  /** What to render after a render error. `reset` renders the children again. */
  fallback: ReactNode | ((props: PlatformErrorFallbackProps) => ReactNode);
  /** Label for the report context (`error.source`). Default `boundary`. */
  source?: string;
  /**
   * Called with the error as well, e.g. to send it to Sentry first and pass its event id back. If it
   * throws, the fallback still renders and the client's `onError` gets what it threw.
   */
  onError?(error: unknown, info: ErrorInfo): Pick<ReportErrorOptions, 'eventId'> | void;
}

interface PlatformErrorBoundaryState {
  readonly error: unknown;
  readonly failed: boolean;
}

const NOT_FAILED: PlatformErrorBoundaryState = { error: null, failed: false };

/**
 * An error boundary that calls `ops.feedback.reportError` (an error prompt when the manifest sets
 * `feedback.onError`) and renders `fallback`. Only the error's type reaches the report.
 */
export class PlatformErrorBoundary extends Component<PlatformErrorBoundaryProps, PlatformErrorBoundaryState> {
  static override contextType = PlatformContext;
  override state = NOT_FAILED;

  static getDerivedStateFromError(error: unknown): PlatformErrorBoundaryState {
    return { error, failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    // No `declare context` field: Metro's Babel preset rejects `declare` (see test/babel.test.ts).
    const ops = this.context as AnyPlatform | null;
    let eventId: string | undefined;
    try {
      eventId = this.props.onError?.(error, info)?.eventId;
    } catch (err) {
      ops?.runtime.error('PlatformErrorBoundary.onError', err);
    }
    ops?.feedback?.reportError(error, { source: this.props.source ?? 'boundary', eventId });
  }

  reset = () => this.setState(NOT_FAILED);

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const { fallback } = this.props;
    return typeof fallback === 'function' ? fallback({ error: this.state.error, reset: this.reset }) : fallback;
  }
}
