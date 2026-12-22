/** Check-ins (spec §12): the snapshot an install sends and when it is worth sending again. Pure. */
import type { Identity, PresenceSnapshot } from './plugin';

export interface PresenceInput {
  installId: string;
  /** Unknown fields may be `undefined` or `null`; they are left out. */
  app: {
    id: string;
    platform: string;
    version: string;
    build?: number | null;
    osVersion?: string | null;
    locale?: string | null;
    region?: string | null;
    installSource?: string | null;
  };
  sessions: number;
  /** Epoch milliseconds. */
  firstSeenAt: number;
  now: number;
  /** The final update decision; `null` without a manifest. */
  update: { outcome: string; ruleId?: string | null; target?: string | null } | null;
  identity: Identity | null;
}

const present = <T,>(v: T | null | undefined): v is T => v !== undefined && v !== null && v !== '';

export function presenceSnapshot(input: PresenceInput): PresenceSnapshot {
  const a = input.app;
  const u = input.update;
  return {
    installId: input.installId,
    app: {
      id: a.id,
      platform: a.platform,
      version: a.version,
      ...(present(a.build) ? { build: a.build } : {}),
      ...(present(a.osVersion) ? { osVersion: a.osVersion } : {}),
      ...(present(a.locale) ? { locale: a.locale } : {}),
      ...(present(a.region) ? { region: a.region } : {}),
      ...(present(a.installSource) ? { installSource: a.installSource } : {}),
    },
    sessions: input.sessions,
    firstSeenAt: new Date(input.firstSeenAt).toISOString(),
    ...(u
      ? {
          update: {
            outcome: u.outcome,
            ...(present(u.ruleId) ? { ruleId: u.ruleId } : {}),
            ...(present(u.target) ? { target: u.target } : {}),
          },
        }
      : {}),
    ...(input.identity ? { identity: input.identity } : {}),
    at: new Date(input.now).toISOString(),
  };
}

/** JSON with object keys sorted, so the key does not depend on the order traits were set in. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(value ?? null);
}

/** What makes a check-in worth sending before the interval: everything but counters and time. */
export function presenceKey(s: Pick<PresenceSnapshot, 'app' | 'update' | 'identity'>): string {
  return canonical({ app: s.app, update: s.update ?? null, identity: s.identity ?? null });
}

/** Send now? Yes when forced, the first time, when the key changed, or once the interval passed. */
export function checkInDue(
  last: { key: string; at: number } | null,
  key: string,
  now: number,
  intervalMs: number,
  force = false,
): boolean {
  return force || !last || last.key !== key || now - last.at >= intervalMs;
}
