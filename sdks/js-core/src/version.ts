/** Version comparison as defined in spec §4. Returns -1, 0 or 1. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const [coreA, preA] = split(a);
  const [coreB, preB] = split(b);
  const length = Math.max(coreA.length, coreB.length);
  for (let i = 0; i < length; i++) {
    const x = coreA[i] ?? 0;
    const y = coreB[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (preA === preB) return 0;
  if (preA === null) return 1;
  if (preB === null) return -1;
  return preA < preB ? -1 : 1;
}

function split(version: string): [number[], string | null] {
  const trimmed = version.trim().replace(/^v/i, '');
  const dash = trimmed.indexOf('-');
  const core = dash === -1 ? trimmed : trimmed.slice(0, dash);
  const pre = dash === -1 ? null : trimmed.slice(dash + 1);
  const parts = core.split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : 0));
  return [parts, pre];
}

export const versionLt = (a: string, b: string) => compareVersions(a, b) < 0;
