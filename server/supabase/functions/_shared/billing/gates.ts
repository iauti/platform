// Generated from packages/billing/src/gates.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Entitlements and gates: pure functions from a plan (and current usage) to a decision. The
 * server enforces with them; the dashboard shows the same decision to explain a limit.
 */
import { PLANS, planOf, plansAbove, type Plan, type PlanId, type PlanLimits } from './plans.ts';

export type Entitlements = PlanLimits & { plan: PlanId; planName: string };

/** What an account on `plan` may do. Unknown plan values read as Free. */
export function entitlements(plan: PlanId | Plan | string | null | undefined): Entitlements {
  const p = typeof plan === 'object' && plan ? plan : planOf(plan);
  return { ...p.limits, plan: p.id, planName: p.name };
}

export type GateReason = 'app_limit' | 'screenshots' | 'team_members' | 'cloud_push';

export type GateDecision =
  | { allowed: true }
  | { allowed: false; reason: GateReason; limit: number | null; message: string; upgradeTo: PlanId };

const allow: GateDecision = { allowed: true };
/** The cheapest plan above the account's that passes `ok` (Studio when none does). */
export function upgradeFor(e: Entitlements, ok: (l: PlanLimits) => boolean): PlanId {
  return plansAbove(e.plan).find((id) => ok(PLANS[id].limits)) ?? 'studio';
}

const deny = (reason: GateReason, limit: number | null, message: string, upgradeTo: PlanId): GateDecision => ({
  allowed: false,
  reason,
  limit,
  message,
  upgradeTo,
});

const nameOf = (id: PlanId) => PLANS[id].name;

const apps = (n: number) => `${n} app${n === 1 ? '' : 's'}`;

/** May the account create one more app, owning `ownedApps` now? */
export function canCreateApp(e: Entitlements, ownedApps: number): GateDecision {
  if (e.apps === null || ownedApps < e.apps) return allow;
  const to = upgradeFor(e, (l) => l.apps === null || l.apps > ownedApps);
  return deny('app_limit', e.apps, `The ${e.planName} plan includes ${apps(e.apps)}. Upgrade to ${nameOf(to)} to add more.`, to);
}

/** Are screenshots attached to feedback stored? On Free the report is kept and its attachments dropped. */
export function canAttachScreenshots(e: Entitlements): GateDecision {
  if (e.screenshots) return allow;
  const to = upgradeFor(e, (l) => l.screenshots);
  return deny('screenshots', null, `Screenshots with feedback are part of ${nameOf(to)} and up. Reports still arrive, without their screenshots.`, to);
}

/** May someone besides the owner be added to the account's projects (now `members` incl. the owner)? */
export function canAddMember(e: Entitlements, members: number): GateDecision {
  if (e.teamMembers || members < 1) return allow;
  const to = upgradeFor(e, (l) => l.teamMembers);
  return deny('team_members', 1, `Team members are part of ${nameOf(to)} and up. On ${e.planName} only the owner has access.`, to);
}

/**
 * May the platform deliver update reminders itself (APNs, FCM, Expo), send them automatically and
 * keep delivery stats? Without it reminders still go out by hand through the customer's provider.
 */
export function canUseCloudPush(e: Entitlements): GateDecision {
  if (e.cloudPush) return allow;
  const to = upgradeFor(e, (l) => l.cloudPush);
  return deny('cloud_push', null, `IAUTI Cloud delivery (APNs, FCM, Expo), automatic reminders and delivery stats are part of ${nameOf(to)} and up. On ${e.planName}, send through your own webhook or OneSignal.`, to);
}

/**
 * The history window a query may use: the requested days, at most the plan's. `since` is the
 * oldest timestamp to show (`created_at >= since`).
 */
export function historyWindow(e: Entitlements, requestedDays: number, now: Date = new Date()) {
  const asked = Number.isFinite(requestedDays) && requestedDays > 0 ? Math.floor(requestedDays) : e.historyDays;
  const days = Math.min(asked, e.historyDays);
  return { days, clamped: asked > days, since: new Date(now.getTime() - days * 86_400_000) };
}

/** Whether a stored row is inside the plan's history. */
export function inHistory(e: Entitlements, createdAt: string | Date, now: Date = new Date()): boolean {
  const t = new Date(createdAt).getTime();
  return Number.isFinite(t) && t >= now.getTime() - e.historyDays * 86_400_000;
}

export type UsageLevel = 'ok' | 'near' | 'over';

/** From this share of the limit on, the dashboard warns (and a usage notice may go out). */
export const NEAR_LIMIT = 0.8;

/**
 * Monthly active installs against the plan. Soft: `over` only changes what the dashboard says;
 * check-ins and reports keep being accepted.
 */
export function installUsage(e: Entitlements, activeInstalls: number) {
  const used = Math.max(0, Math.floor(activeInstalls || 0));
  const limit = e.monthlyActiveInstalls;
  const ratio = limit > 0 ? used / limit : 0;
  const level: UsageLevel = ratio > 1 ? 'over' : ratio >= NEAR_LIMIT ? 'near' : 'ok';
  return { used, limit, ratio, level };
}

/**
 * Feedback attachments under the plan. Paid plans keep them. Free keeps the report and drops every
 * attachment (a 403 would make the SDK drop or retry the whole report, and the text is what
 * matters); the API says how many it dropped.
 */
export function feedbackAttachments<T>(e: Entitlements, attachments: readonly T[] | null | undefined): { keep: T[]; dropped: number } {
  const list = Array.isArray(attachments) ? [...attachments] : [];
  return canAttachScreenshots(e).allowed ? { keep: list, dropped: 0 } : { keep: [], dropped: list.length };
}
