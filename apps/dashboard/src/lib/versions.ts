/** Version compare from spec §4: core is dot-separated integers, a pre-release is lower. */
export function compareVersions(a: string, b: string): number {
  const split = (v: string) => {
    const s = v.trim().replace(/^v/i, '');
    const dash = s.indexOf('-');
    const core = dash === -1 ? s : s.slice(0, dash);
    const pre = dash === -1 ? null : s.slice(dash + 1);
    return { parts: core.split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : 0)), pre };
  };
  const x = split(a);
  const y = split(b);
  const n = Math.max(x.parts.length, y.parts.length);
  for (let i = 0; i < n; i++) {
    const d = (x.parts[i] ?? 0) - (y.parts[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

export function maxVersion(versions: Iterable<string>): string | null {
  let best: string | null = null;
  for (const v of versions) if (best === null || compareVersions(v, best) > 0) best = v;
  return best;
}

export interface PlatformTargets {
  minimum?: string;
  latest?: string;
}

/** `platforms` of a manifest, read leniently. */
export function manifestPlatforms(manifest: unknown): Record<string, PlatformTargets> {
  const out: Record<string, PlatformTargets> = {};
  if (!manifest || typeof manifest !== 'object') return out;
  const platforms = (manifest as { platforms?: unknown }).platforms;
  if (!platforms || typeof platforms !== 'object') return out;
  for (const [name, value] of Object.entries(platforms as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const v = value as Record<string, unknown>;
    out[name] = {
      ...(typeof v.minimum === 'string' ? { minimum: v.minimum } : {}),
      ...(typeof v.latest === 'string' ? { latest: v.latest } : {}),
    };
  }
  return out;
}

/**
 * The "latest" a platform's installs are compared against: the manifest's `latest` when set,
 * otherwise the newest version seen among installs.
 */
export function latestByPlatform(
  manifest: unknown,
  seen: { platform: string; app_version: string }[],
): Record<string, { version: string; fromManifest: boolean }> {
  const fromManifest = manifestPlatforms(manifest);
  const seenBy = new Map<string, string[]>();
  for (const row of seen) seenBy.set(row.platform, [...(seenBy.get(row.platform) ?? []), row.app_version]);
  const out: Record<string, { version: string; fromManifest: boolean }> = {};
  for (const platform of new Set([...Object.keys(fromManifest), ...seenBy.keys()])) {
    const latest = fromManifest[platform]?.latest;
    if (latest) out[platform] = { version: latest, fromManifest: true };
    else {
      const max = maxVersion(seenBy.get(platform) ?? []);
      if (max) out[platform] = { version: max, fromManifest: false };
    }
  }
  return out;
}
