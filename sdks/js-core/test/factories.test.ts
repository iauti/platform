import { describe, expect, it } from 'vitest';
import {
  EvalContextFactory,
  ReviewDecisionFactory,
  ReviewMomentResultFactory,
  ReviewPromptRecordFactory,
  SessionRecordFactory,
  StartResultFactory,
  UpdateResultFactory,
  type Manifest,
} from '../src';

// Expectations spell each shape out on purpose: they pin what the factories build.

describe('UpdateResultFactory', () => {
  it('carries the store link only when the platform has one', () => {
    expect(UpdateResultFactory.none('exempt', 'https://store/app')).toEqual({
      outcome: 'none',
      reason: 'exempt',
      storeUrl: 'https://store/app',
    });
    expect(UpdateResultFactory.none('up_to_date', '')).toEqual({ outcome: 'none', reason: 'up_to_date' });
    expect(UpdateResultFactory.noManifest()).toEqual({ outcome: 'none', reason: 'no_manifest' });
  });

  it('names the version outcomes', () => {
    expect(UpdateResultFactory.belowMinimum()).toEqual({ outcome: 'required', reason: 'below_minimum' });
    expect(UpdateResultFactory.belowLatest('s')).toEqual({ outcome: 'recommended', reason: 'below_latest', storeUrl: 's' });
    expect(UpdateResultFactory.matchedRule({ id: 'r1', outcome: 'notice' })).toEqual({
      outcome: 'notice',
      reason: 'rule',
      ruleId: 'r1',
    });
  });

  it('floors a rule to required: keeps its target and text, drops its id', () => {
    const rule = {
      ...UpdateResultFactory.matchedRule({ id: 'r1', outcome: 'recommended' }, 's'),
      target: '2.0.0',
      message: { en: { title: 'Update' } },
      format: 'plain' as const,
    };
    const floored = UpdateResultFactory.floored(rule);
    expect(floored).toEqual({
      outcome: 'required',
      reason: 'below_minimum',
      storeUrl: 's',
      target: '2.0.0',
      message: { en: { title: 'Update' } },
      format: 'plain',
    });
    expect('ruleId' in floored).toBe(false);
    expect(rule.ruleId).toBe('r1');
  });
});

describe('EvalContextFactory', () => {
  it('leaves out what the install does not know', () => {
    expect(EvalContextFactory.of({ app: 'a', platform: 'ios', version: '1.0.0', locale: '' }, undefined, undefined, 5)).toEqual(
      { platform: 'ios', version: '1.0.0', now: 5 },
    );
    expect(
      EvalContextFactory.of(
        { app: 'a', platform: 'ios', version: '1.0.0', build: 0, osVersion: '17', region: 'AT', locale: 'de', installSource: 'appstore', bundleId: 'x' },
        'id',
        'hash',
        5,
      ),
    ).toEqual({
      platform: 'ios',
      version: '1.0.0',
      build: 0,
      osVersion: '17',
      region: 'AT',
      locale: 'de',
      installSource: 'appstore',
      installId: 'id',
      installHash: 'hash',
      now: 5,
    });
    expect(EvalContextFactory.notStarted()).toEqual({ platform: '', version: '0', now: 0 });
  });
});

describe('review factories', () => {
  it('builds decisions, moment results and prompt records', () => {
    expect(ReviewDecisionFactory.show()).toEqual({ show: true, reason: 'ok' });
    expect(ReviewDecisionFactory.declined('cooldown')).toEqual({ show: false, reason: 'cooldown' });
    expect(ReviewMomentResultFactory.shown()).toEqual({ shown: true, reason: 'ok' });
    expect(ReviewMomentResultFactory.skipped('update_pending')).toEqual({ shown: false, reason: 'update_pending' });
    expect(ReviewPromptRecordFactory.shown(7, '1.2.0')).toEqual({ at: 7, version: '1.2.0' });
  });
});

describe('runtime records', () => {
  it('counts launches from an unseen install', () => {
    expect(SessionRecordFactory.unseen(9)).toEqual({ sessions: 0, firstSeenAt: 9 });
    expect(SessionRecordFactory.first(9)).toEqual({ sessions: 1, firstSeenAt: 9 });
    expect(SessionRecordFactory.next({ sessions: 4, firstSeenAt: 1 })).toEqual({ sessions: 5, firstSeenAt: 1 });
  });

  it('says where the manifest came from', () => {
    const manifest = { schema: 1, app: 'a' } as unknown as Manifest;
    expect(StartResultFactory.remote(manifest)).toEqual({ source: 'remote', manifest });
    expect(StartResultFactory.local(manifest)).toEqual({ source: 'cache', manifest });
    expect(StartResultFactory.local(null)).toEqual({ source: 'none', manifest: null });
  });
});
