import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN, INSTALL_CAP, PLANS, PLAN_IDS } from '../src';

/**
 * The database enforces one limit itself (apps per account, in create_app). Its copy of the
 * catalogue is `ops.plan_app_limit` in the newest migration that defines it.
 */
const dir = fileURLToPath(new URL('../../../server/supabase/migrations/', import.meta.url));
const all = readdirSync(dir)
  .sort()
  .map((f) => readFileSync(dir + f, 'utf8'));
const latest = all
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
  it('the accounts plan column defaults to the default plan', () => {
    const created = all.find((sql) => sql.includes('create table ops.accounts'))!;
    expect(created.match(/plan text not null default '(\w+)'/)?.[1]).toBe(DEFAULT_PLAN);
  });
  it.each(['accounts', 'withdrawals'])('the newest ops.%s plan check lists every plan', (table) => {
    // Either the column's own check (create table) or a later accounts_plan_check constraint.
    const lists = all.flatMap((sql) => {
      const own = sql.includes(`create table ops.${table}`) ? sql.slice(sql.indexOf(`create table ops.${table}`)).match(/\bplan text not null default '\w+' check \(plan in \(([^)]+)\)\)/)?.[1] : undefined;
      const added = [...sql.matchAll(new RegExp(`alter table ops\\.${table} add constraint ${table}_plan_check check \\(plan in \\(([^)]+)\\)\\)`, 'g'))].map((m) => m[1]);
      return [own, ...added].filter((x): x is string => Boolean(x));
    });
    expect(lists.at(-1)?.split(',').map((s) => s.trim().replace(/'/g, '')).sort()).toEqual([...PLAN_IDS].sort());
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

describe('ops.plan_install_limit mirrors the catalogue', () => {
  const installs = sqlBody('ops.plan_install_limit');
  it.each(PLAN_IDS)('%s', (id) => {
    const explicit = installs.match(new RegExp(`when '${id}' then (\\d+)`));
    const fallback = installs.match(/else (\d+)/);
    const value = explicit?.[1] ?? (id === DEFAULT_PLAN ? fallback?.[1] : undefined);
    expect(Number(value)).toBe(PLANS[id].limits.monthlyActiveInstalls);
  });
});

describe('ops.install_capped mirrors INSTALL_CAP', () => {
  const capped = sqlBody('ops.install_capped');
  it('ratio', () => expect(Number(capped.match(/\* ([\d.]+)/)?.[1])).toBe(INSTALL_CAP.ratio));
  it('grace', () => expect(Number(capped.match(/interval '(\d+) days'/)?.[1])).toBe(INSTALL_CAP.graceDays));
});
