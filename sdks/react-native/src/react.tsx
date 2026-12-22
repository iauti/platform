/** React bindings: one provider, small hooks that re-render only on the value they read. */
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import type {
  PlatformBase,
  FeedbackApi,
  FeedbackConfig,
  Notice,
  NoticesApi,
  Store,
  Thread,
  UpdatesApi,
  UpdateState,
} from '@iauti/platform';

type AnyOps = PlatformBase & Partial<{ updates: UpdatesApi; notices: NoticesApi; feedback: FeedbackApi }>;

const Context = createContext<AnyOps | null>(null);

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
