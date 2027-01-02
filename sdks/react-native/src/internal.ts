/** Helpers the hooks share. Not exported from the package. */
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import type { Store, Thread } from '@iauti/platform';

/** One array for "no threads", so its identity is stable across renders. */
export const NO_THREADS: Thread[] = [];

const unsubscribed = () => undefined;

/** A ref holding the last committed `value`, for effects that must not run again when it changes. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

/** A store's value, or `fallback` while there is none (no provider, no such module). */
export function useOptionalStore<T>(store: Store<T> | null | undefined, fallback: T): T {
  const subscribe = useCallback((listener: () => void) => (store ? store.subscribe(listener) : unsubscribed), [store]);
  const get = () => (store ? store.get() : fallback);
  return useSyncExternalStore(subscribe, get, get);
}
