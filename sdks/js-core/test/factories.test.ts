import { describe, expect, it } from 'vitest';
import {
  AttachmentFactory,
  base64Bytes,
  CapturedErrorFactory,
  EvalContextFactory,
  FeedbackPromptFactory,
  IdeaFactory,
  ReportAppFactory,
  ReportUpdateFactory,
  ReviewDecisionFactory,
  ReviewMomentResultFactory,
  reviewDecided,
  ReviewPromptRecordFactory,
  SessionRecordFactory,
  SinkResultFactory,
  StartResultFactory,
  SubmitResultFactory,
  ThreadFactory,
  UpdateResultFactory,
  type FeedbackTriggerConfig,
  type ReviewMomentReason,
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
    expect(ReviewMomentResultFactory.shown()).toEqual({ shown: true, reason: 'ok', decided: true });
    expect(ReviewMomentResultFactory.skipped('update_pending')).toEqual({ shown: false, reason: 'update_pending', decided: true });
    expect(ReviewMomentResultFactory.skipped('unknown_moment')).toEqual({ shown: false, reason: 'unknown_moment', decided: false });
    expect(['disabled', 'unknown_moment', 'unavailable'].map((r) => reviewDecided(r as ReviewMomentReason))).toEqual([false, false, false]);
    expect(reviewDecided('cooldown')).toBe(true);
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

describe('feedback factories', () => {
  const ask: FeedbackTriggerConfig = { action: 'ask', screenshot: 'offer', userCanDisable: false };
  const shot = { filename: 'screen.jpg', contentType: 'image/jpeg', data: 'AAAA' };

  it('raises a prompt from the trigger settings, the screen and the error', () => {
    expect(FeedbackPromptFactory.raised('shake', 'ask', ask, 3)).toEqual({
      trigger: 'shake',
      action: 'ask',
      at: 3,
      screenshotMode: 'offer',
    });
    expect(
      FeedbackPromptFactory.raised('error', 'form', { ...ask, action: 'form', screenshot: 'attach', kind: 'bug' }, 3, shot, {
        eventId: 'e1',
        errorName: 'TypeError',
        source: undefined,
      }),
    ).toEqual({
      trigger: 'error',
      action: 'form',
      at: 3,
      kind: 'bug',
      screenshot: shot,
      screenshotMode: 'attach',
      eventId: 'e1',
      errorName: 'TypeError',
    });
  });

  it('builds each submit status', () => {
    expect(SubmitResultFactory.sent('r1')).toEqual({ status: 'sent', id: 'r1' });
    expect(SubmitResultFactory.sent('r1', 't1')).toEqual({ status: 'sent', id: 'r1', threadToken: 't1' });
    expect(SubmitResultFactory.queued('r1')).toEqual({ status: 'queued', id: 'r1' });
    expect(SubmitResultFactory.failed('r1')).toEqual({ status: 'failed', id: 'r1' });
    expect(SubmitResultFactory.invalid('too_long')).toEqual({ status: 'invalid', error: 'too_long' });
  });

  it('opens a thread with nothing unread', () => {
    expect(ThreadFactory.opened('t1', 'r1', 8)).toEqual({ token: 't1', reportId: 'r1', createdAt: 8, unread: 0 });
  });

  it("builds the report's app and update parts", () => {
    expect(ReportAppFactory.of({ app: 'a', platform: 'ios', version: '1.0.0', build: 0, region: 'AT', bundleId: 'x' })).toEqual({
      id: 'a',
      platform: 'ios',
      version: '1.0.0',
      build: 0,
    });
    expect(ReportUpdateFactory.of({ outcome: 'recommended', ruleId: 'r1' }, 0)).toEqual({
      outcome: 'recommended',
      ruleId: 'r1',
      manifestVersion: 0,
    });
    expect(ReportUpdateFactory.of({ outcome: 'none' })).toEqual({ outcome: 'none' });
  });
});

describe('plugin contract factories', () => {
  it('sizes a screenshot from its base64', () => {
    expect(base64Bytes('AAAAAAAA')).toBe(6);
    expect(AttachmentFactory.screenshot('AAAAAAAA')).toEqual({
      filename: 'screen.jpg',
      contentType: 'image/jpeg',
      data: 'AAAAAAAA',
      bytes: 6,
    });
  });

  it('picks a threaded sink result only for a token', () => {
    expect(SinkResultFactory.of('t1')).toEqual({ threadToken: 't1' });
    expect(SinkResultFactory.of('')).toEqual({});
    expect(SinkResultFactory.of(null)).toEqual({});
    expect(SinkResultFactory.threaded('')).toEqual({ threadToken: '' });
    expect(SinkResultFactory.unthreaded()).toEqual({});
  });

  it('keeps a captured error to what it knows', () => {
    expect(CapturedErrorFactory.event('TypeError', 'e1')).toEqual({ errorName: 'TypeError', eventId: 'e1' });
    expect(CapturedErrorFactory.event(undefined, '')).toEqual({});
  });

  it('opens a proposed idea with its proposer\'s vote', () => {
    expect(IdeaFactory.proposed('i1', 'Dark mode')).toEqual({ id: 'i1', title: 'Dark mode', status: 'open', votes: 1, voted: true });
  });
});
