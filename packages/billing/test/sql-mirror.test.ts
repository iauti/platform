import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN, PLANS, PLAN_IDS } from '../src';

/**
 * The database enforces one limit itself (apps per account, in create_app). Its copy of the
 * catalogue is `ops.plan_app_limit` in the newest migration that defines it.
 */
const dir = fileURLToPath(new URL('../../../server/supabase/migrations/', import.meta.url));
const latest = readdirSync(dir)
  .sort()
  .map((f) => readFileSync(dir + f, 'utf8'))
  .filter((sql) => sql.includes('function ops.plan_app_limit'))
  .at(-1)!;
const body = latest.slice(latest.indexOf('function ops.plan_app_limit')).split('$$')[1]!;

describe('ops.plan_app_limit mirrors the catalogue', () => {
  it('is defined in a migration', () => expect(body).toMatch(/case p_plan/));
  it.each(PLAN_IDS)('%s', (id) => {
    const explicit = body.match(new RegExp(`when '${id}' then (null|\\d+)`));
    const fallback = body.match(/else (null|\d+)/);
    const value = explicit?.[1] ?? (id === DEFAULT_PLAN ? fallback?.[1] : undefined);
    expect(value === 'null' ? null : Number(value)).toBe(PLANS[id].limits.apps);
  });
  it('anything unknown is the default plan’s limit', () => {
    expect(Number(body.match(/else (\d+)/)?.[1])).toBe(PLANS[DEFAULT_PLAN].limits.apps);
  });
  it('the plan check constraint lists every plan', () => {
    const check = latest.match(/plan text not null default '(\w+)' check \(plan in \(([^)]+)\)\)/);
    expect(check?.[1]).toBe(DEFAULT_PLAN);
    expect(check?.[2]?.split(',').map((s) => s.trim().replace(/'/g, '')).sort()).toEqual([...PLAN_IDS].sort());
  });
});

/** The newest migration body of `fn` (between its first pair of `$$`). */
function sqlBody(fn: string): string {
  const sql = readdirSync(dir)
    .sort()
    .map((f) => readFileSync(dir + f, 'utf8'))
    .filter((s) => s.includes(`function ${fn}(`))
    .at(-1);
  if (!sql) throw new Error(`no migration defines ${fn}`);
  return sql.slice(sql.indexOf(`function ${fn}(`)).split('$$')[1]!;
}

describe('ops.plan_history_days mirrors the catalogue', () => {
  const history = sqlBody('ops.plan_history_days');
  it.each(PLAN_IDS)('%s', (id) => {
    const explicit = history.match(new RegExp(`when '${id}' then (\\d+)`));
    const fallback = history.match(/else (\d+)/);
    const value = explicit?.[1] ?? (id === DEFAULT_PLAN ? fallback?.[1] : undefined);
    expect(Number(value)).toBe(PLANS[id].limits.historyDays);
  });
  it('anything unknown is the default plan’s window', () => {
    expect(Number(history.match(/else (\d+)/)?.[1])).toBe(PLANS[DEFAULT_PLAN].limits.historyDays);
  });
});

describe('ops.plan_team_members mirrors the catalogue', () => {
  const team = sqlBody('ops.plan_team_members');
  it.each(PLAN_IDS)('%s', (id) => {
    const explicit = team.match(new RegExp(`when '${id}' then (true|false)`));
    const fallback = team.match(/else (true|false)/);
    const value = explicit?.[1] ?? (id === DEFAULT_PLAN ? fallback?.[1] : undefined);
    expect(value === 'true').toBe(PLANS[id].limits.teamMembers);
  });
  it('anything unknown is the default plan’s', () => {
    expect(team.match(/else (true|false)/)?.[1] === 'true').toBe(PLANS[DEFAULT_PLAN].limits.teamMembers);
  });
});

describe('ops.plan_cloud_push mirrors the catalogue', () => {
  const push = sqlBody('ops.plan_cloud_push');
  it.each(PLAN_IDS)('%s', (id) => {
    const explicit = push.match(new RegExp(`when '${id}' then (true|false)`));
    const fallback = push.match(/else (true|false)/);
    const value = explicit?.[1] ?? (id === DEFAULT_PLAN ? fallback?.[1] : undefined);
    expect(value === 'true').toBe(PLANS[id].limits.cloudPush);
  });
  it('anything unknown is the default plan’s', () => {
    expect(push.match(/else (true|false)/)?.[1] === 'true').toBe(PLANS[DEFAULT_PLAN].limits.cloudPush);
  });
});
