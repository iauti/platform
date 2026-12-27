/**
 * Deep links into the harness: `iauti-harness://scenario/<id>?case=<n>` (also `…/scenario/<id>/<n>`),
 * with optional `&theme=light|dark&locale=<tag>`. Android tests open scenarios this way, since it
 * has no NSUserDefaults launch arguments. Plain TypeScript, so it is tested without React Native.
 */
import { scenario as findScenario } from './scenarios/catalogue';

export interface Route {
  id: string;
  caseIndex: number;
  /** Bumped by every link, so the same link twice starts the scenario afresh. */
  n: number;
  theme?: string;
  locale?: string;
}

let linkCount = 0;
export const nextLinkCount = () => ++linkCount;

export function parseLink(url: string): Route | null {
  const m = /^iauti-harness:\/\/scenario\/([a-z0-9-]+)(?:\/(\d+))?(?:\?(.*))?$/.exec(url);
  if (!m || !findScenario(m[1]!)) return null;
  const query = new Map(
    (m[3] ?? '')
      .split('&')
      .filter(Boolean)
      .map((kv) => kv.split('=').map(decodeURIComponent) as [string, string]),
  );
  const route: Route = { id: m[1]!, caseIndex: Number(m[2] ?? query.get('case') ?? 0), n: nextLinkCount() };
  if (query.get('theme')) route.theme = query.get('theme');
  if (query.get('locale')) route.locale = query.get('locale');
  return route;
}

/** `iauti-harness://live`, optionally `?key=<public key>` (Android's stand-in for -harnessLiveKey). */
export function parseLiveLink(url: string): { key?: string } | null {
  const m = /^iauti-harness:\/\/live\/?(?:\?(.*))?$/.exec(url);
  if (!m) return null;
  const key = new URLSearchParams(m[1] ?? '').get('key');
  return key ? { key } : {};
}
