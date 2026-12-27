/**
 * Starting the client on a device: once per app run, with what every app otherwise writes by hand
 * (reports that waited for the network go out and team replies come in when the app is back in
 * the foreground, the push token kept in step).
 */
import { AppState } from 'react-native';
import { syncPushToken, type FeedbackApi, type PlatformBase, type PushTokenSource } from '@iauti/platform';

/** The parts of a client `startPlatform` uses. */
export type StartablePlatform = Pick<PlatformBase, 'start' | 'refresh' | 'identify'> & {
  feedback?: Pick<FeedbackApi, 'flush' | 'refreshThreads'>;
};

export interface StartPlatformOptions {
  /** Keep the dashboard's push token in step with your push library (see `PushTokenSource`). */
  push?: PushTokenSource;
  /**
   * Fetch the manifest again whenever the app comes back to the foreground. Default true; turn it
   * off when your own update gate already refreshes then.
   */
  refreshOnForeground?: boolean;
}

/** Clients already started in this JS context: a fast refresh re-running the call starts nothing twice. */
const started = new WeakMap<object, () => void>();

/**
 * Starts the client without waiting (the cached manifest applies at once, a fresh one when it
 * arrives), and on every return to the foreground sends queued reports, fetches new replies and,
 * unless turned off, the manifest. Safe to call more than once for the same client. Returns the
 * stop, which removes the listeners.
 */
export function startPlatform(ops: StartablePlatform, options: StartPlatformOptions = {}): () => void {
  const running = started.get(ops);
  if (running) return running;
  const quiet = (work: () => Promise<unknown> | undefined) => {
    try {
      void work()?.catch(() => undefined);
    } catch {
      /* a failing module must not break the app's start */
    }
  };
  quiet(() => ops.start());
  const stopPush = options.push ? syncPushToken(ops, options.push) : undefined;
  const refresh = options.refreshOnForeground ?? true;
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    if (refresh) quiet(() => ops.refresh());
    quiet(() => ops.feedback?.flush());
    quiet(() => ops.feedback?.refreshThreads());
  });
  const stop = () => {
    subscription.remove();
    stopPush?.();
    started.delete(ops);
  };
  started.set(ops, stop);
  return stop;
}
