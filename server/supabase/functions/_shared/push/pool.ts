// Generated from packages/push/src/pool.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
import type { DeliveryResult, Outgoing } from './types.ts';

/** Runs `fn` over `items` with at most `limit` in flight. */
export async function pool<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const chunks = <T>(items: readonly T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

export const all = (batch: readonly Outgoing[], status: DeliveryResult['status'], error?: string): DeliveryResult[] =>
  batch.map((o) => ({ installId: o.recipient.installId, status, ...(error ? { error } : {}) }));

/** A network error or timeout as a failure code (no message: it may echo the request). */
export const networkCode = (err: unknown) => ((err as Error)?.name === 'TimeoutError' || (err as Error)?.name === 'AbortError' ? 'timeout' : 'network');

export const timeout = (ms: number) => (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined);
