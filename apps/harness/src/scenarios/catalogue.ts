/**
 * Every scenario the harness shows. A scenario is a list of cases; each case is a fixed manifest,
 * fixed device facts and a fixed clock, so nothing needs the network. Cases marked
 * `spec/conformance/…` carry the spec's own expectation; `harness` cases are checked against the
 * pure evaluator by test/catalogue.test.ts.
 */
import type { LocalizedText, Manifest } from '@iauti/platform';
import { feedbackCases, noticeCases, reviewCases, updateCase } from './conformance';
import type { Case, Device, Scenario } from './types';

const NOW = '2026-12-22T10:00:00Z';
const IOS: Device = { platform: 'ios', version: '1.4.0', osVersion: '26.0', region: 'AT', installSource: 'testflight' };

const harness = (c: Omit<Case, 'source' | 'installId' | 'now' | 'device'> & Partial<Pick<Case, 'installId' | 'now' | 'device'>>): Case => ({
  source: 'harness',
  installId: 'install-4',
  now: NOW,
  device: IOS,
  ...c,
});

const RELEASE_NOTES = [
  '**Version 2.0** brings:',
  '',
  '1. Faster sync',
  '2. Offline export',
  '3. A new *dark* theme',
  '',
  'Read the [release notes](https://example.com/notes).',
].join('\n');

const TEN_FIXES = [
  'Ten fixes in this build:',
  '',
  ...Array.from({ length: 10 }, (_, i) => `${i + 1}. Fix number ${i + 1}`),
  '',
  '- Bullets work too',
  '- So does _italic_ and **bold**',
  '',
  'Questions? <mailto:support@example.com>',
].join('\n');

const markdownUpdate = (extra: Partial<Manifest['platforms']> = {}): Manifest => ({
  schemaVersion: 1,
  manifestVersion: 1,
  platforms: {
    ios: {
      minimum: '1.0.0',
      latest: '2.0.0',
      storeUrl: 'https://apps.apple.com/app/id1',
      format: 'markdown',
      message: { en: { title: 'Version 2.0 is here', body: RELEASE_NOTES, action: 'Update now' } },
    },
    ...extra,
  },
});

const LOCALIZED: LocalizedText = {
  en: { title: 'Update available', body: 'Version 2.0 is ready.', action: 'Update' },
  de: { title: 'Update verfügbar', body: 'Version 2.0 ist da.', action: 'Aktualisieren' },
  ru: { title: 'Доступно обновление', body: 'Версия 2.0 готова.', action: 'Обновить' },
  ro: { title: 'Actualizare disponibilă', body: 'Versiunea 2.0 este gata.', action: 'Actualizează' },
};
const localizedManifest: Manifest = {
  schemaVersion: 1,
  platforms: { ios: { latest: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1', message: LOCALIZED } },
  notices: [{ id: 'hello', text: LOCALIZED }],
};

const versionText = (title: string, body: string): Manifest => ({
  schemaVersion: 1,
  platforms: { ios: { latest: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1', message: { en: { title, body } } } },
});

const feedbackManifest: Manifest = { schemaVersion: 1, feedback: { screenshot: true, email: 'optional' } };

export const SCENARIOS: Scenario[] = [
  // ── update outcomes ─────────────────────────────────────────────────────────────────────
  {
    id: 'update-none',
    group: 'update',
    title: 'No update',
    summary: 'Up to date, newer, skipped, exempt, no platform entry, no manifest: nothing shows.',
    surfaces: ['update'],
    cases: [
      updateCase('up to date'),
      updateCase('newer than latest'),
      updateCase('skipped version gets no nudge'),
      updateCase('exempt'),
      updateCase('no platform entry'),
      updateCase('no manifest'),
    ],
  },
  {
    id: 'update-recommended',
    group: 'update',
    title: 'Recommended update',
    summary: 'Below latest: a dismissible banner with "Later" and the store button.',
    surfaces: ['update'],
    cases: [
      updateCase('below latest'),
      updateCase('1.2 equals 1.2.0'),
      updateCase('pre-release below its release'),
      updateCase('android baseline'),
    ],
  },
  {
    id: 'update-required',
    group: 'update',
    title: 'Required update (blocking)',
    summary: 'Below minimum: a full-screen gate; no rule can soften the floor.',
    surfaces: ['update'],
    cases: [updateCase('below minimum'), updateCase('floor: below minimum beats a weaker rule')],
  },
  {
    id: 'update-store-not-ready',
    group: 'update',
    title: 'Store not ready',
    summary: 'A fake StoreVersionSource: the store still serves the old build, serves the target, or the lookup failed.',
    surfaces: ['update'],
    cases: [
      updateCase('store still serves the old version'),
      updateCase('store serves the target'),
      updateCase('store lookup failed'),
    ],
  },
  {
    id: 'update-os-unsupported',
    group: 'update',
    title: 'OS too old for the update',
    summary: 'minOs above the device OS: no prompt; exactly the minimum: prompt.',
    surfaces: ['update'],
    cases: [updateCase('os too old for the update'), updateCase('os exactly the minimum')],
  },
  {
    id: 'update-kill-switch',
    group: 'update',
    title: 'Kill switch (block a version)',
    summary: 'A block rule for one version: never softened by the OS or the store check.',
    surfaces: ['update'],
    cases: [
      updateCase('kill switch'),
      updateCase('block is never softened by the OS check'),
      updateCase('block is never softened by the store check'),
      updateCase('version in list'),
    ],
  },
  {
    id: 'update-markdown',
    group: 'update',
    title: 'Formatted update message',
    summary: 'A markdown message (bold, numbered list, link) in the banner and in the gate.',
    surfaces: ['update'],
    cases: [
      harness({
        id: 'recommended',
        label: 'recommended, markdown',
        manifest: markdownUpdate(),
        expect: { update: { outcome: 'recommended', reason: 'below_latest', target: '2.0.0', format: 'markdown' }, title: 'Version 2.0 is here' },
      }),
      harness({
        id: 'required',
        label: 'required, markdown',
        manifest: markdownUpdate(),
        device: { ...IOS, version: '0.9.0' },
        expect: { update: { outcome: 'required', reason: 'below_minimum', target: '2.0.0', format: 'markdown' }, title: 'Version 2.0 is here' },
      }),
      updateCase("format: the platform's markdown message"),
      updateCase("format: a rule's own message keeps the rule's format (plain by default)"),
      updateCase("format: a rule without a message falls back to the platform's message and format"),
      updateCase('format: an unknown value reads as plain'),
      updateCase('format: absent when there is no message'),
    ],
  },

  // ── targeting ───────────────────────────────────────────────────────────────────────────
  {
    id: 'targeting-version',
    group: 'targeting',
    title: 'Version, build and OS ranges',
    summary: 'Rules on build numbers, OS ranges and version lists; a missing value never matches.',
    surfaces: ['update'],
    cases: [
      updateCase('build range'),
      updateCase('build range without a build'),
      updateCase('os range'),
      updateCase('os range without an os version'),
      updateCase('version in list'),
      updateCase('rule without when matches everyone'),
    ],
  },
  {
    id: 'targeting-region-source-window',
    group: 'targeting',
    title: 'Region, install source, time window',
    summary: 'Region compared case-insensitively; TestFlight inside a window whose end is exclusive.',
    surfaces: ['update'],
    cases: [
      updateCase('region compared case-insensitively'),
      updateCase('testflight inside the window'),
      updateCase('window end is exclusive'),
      updateCase('rule target already reached'),
    ],
  },
  {
    id: 'targeting-rollout',
    group: 'targeting',
    title: 'Percentage rollout',
    summary: 'FNV-1a bucket of rule id + install id against rollout × 100.',
    surfaces: ['update'],
    cases: [
      updateCase('in the 50% rollout (bucket 371)'),
      updateCase('outside the 50% rollout (bucket 8466)'),
      updateCase('rollout 100 matches without an install id'),
      updateCase('rollout 0 never matches'),
      updateCase('allowlisted install'),
    ],
  },
  {
    id: 'targeting-facts',
    group: 'targeting',
    title: 'Facts',
    summary: 'App facts (plan, documents, tier): eq, ne, in, ranges, exists.',
    surfaces: ['update'],
    cases: [
      updateCase('fact targets pro users'),
      updateCase('missing fact matches ne'),
      updateCase('missing fact fails eq'),
      updateCase('missing fact fails exists'),
      updateCase('missing fact matches exists false'),
      updateCase('numeric fact range'),
      updateCase('fact in list'),
    ],
  },

  // ── notices ─────────────────────────────────────────────────────────────────────────────
  {
    id: 'notices-spec',
    group: 'notices',
    title: 'Notice targeting',
    summary: 'Window, rollout, region and earlier dismissals pick the active notices.',
    surfaces: ['notices'],
    cases: noticeCases(),
  },
  {
    id: 'notices-styles',
    group: 'notices',
    title: 'Banner, sheet, non-dismissible',
    summary: 'A plain banner, a markdown sheet with a ten-item list, and a notice that cannot be dismissed.',
    surfaces: ['notices'],
    keepStorage: true,
    cases: [
      harness({
        id: 'styles',
        label: 'three notices',
        manifest: {
          schemaVersion: 1,
          notices: [
            { id: 'sync-paused', style: 'banner', text: { en: { title: 'Sync is paused tonight', body: 'Back by 8:00.' } } },
            { id: 'whats-new', style: 'sheet', format: 'markdown', text: { en: { title: "What's new", body: TEN_FIXES } } },
            {
              id: 'terms',
              style: 'banner',
              dismissible: false,
              url: 'https://example.com/terms',
              text: { en: { title: 'New terms from 1 January', action: 'Read' } },
            },
            { id: 'pro-only', when: { facts: [{ fact: 'plan', eq: 'pro' }] }, text: { en: { title: 'Thanks for going Pro' } } },
          ],
        },
        expect: { notices: ['sync-paused', 'whats-new', 'terms'] },
      }),
      harness({
        id: 'pro',
        label: 'plan = pro',
        manifest: {
          schemaVersion: 1,
          notices: [{ id: 'pro-only', when: { facts: [{ fact: 'plan', eq: 'pro' }] }, text: { en: { title: 'Thanks for going Pro' } } }],
        },
        facts: { plan: 'pro' },
        expect: { notices: ['pro-only'] },
      }),
    ],
  },

  // ── formatted text ──────────────────────────────────────────────────────────────────────
  {
    id: 'markdown-spec',
    group: 'text',
    title: 'Markdown reading (spec §10.1)',
    summary: 'Every case of spec/conformance/markdown.json through PlatformText, with the expected parse.',
    surfaces: ['markdown'],
    cases: [harness({ id: 'all', label: 'all cases', manifest: null, expect: {} })],
  },

  // ── review ──────────────────────────────────────────────────────────────────────────────
  {
    id: 'review-moments',
    group: 'review',
    title: 'Review moments and caps',
    summary: 'Sessions, days since install, once per version, cooldown, yearly cap; a fake StoreKit presenter.',
    surfaces: ['review'],
    cases: reviewCases(
      { ok: ['once_per_version'], 'old prompts fall out of the year': ['once_per_version'] },
      // That case's manifest has `minimum: 1.2.0` and the device runs 1.0.0: a required update.
      { 'no review block': 'update_pending' },
    ),
  },
  {
    id: 'review-update-pending',
    group: 'review',
    title: 'No review while an update blocks',
    summary: 'A required update suppresses review moments (update_pending).',
    surfaces: ['update', 'review'],
    cases: [
      harness({
        id: 'blocked',
        label: 'required update',
        manifest: { schemaVersion: 1, platforms: { ios: { minimum: '2.0.0' } }, review: { moments: [{ id: 'export_done' }] } },
        expect: { update: { outcome: 'required', reason: 'below_minimum', target: '2.0.0' }, review: { moment: 'export_done', results: ['update_pending'], spec: 'ok' } },
      }),
      harness({
        id: 'free',
        label: 'up to date',
        manifest: { schemaVersion: 1, platforms: { ios: { minimum: '1.0.0' } }, review: { moments: [{ id: 'export_done' }] } },
        expect: { update: { outcome: 'none', reason: 'up_to_date' }, review: { moment: 'export_done', results: ['ok', 'once_per_version'] } },
      }),
    ],
  },

  // ── feedback ────────────────────────────────────────────────────────────────────────────
  {
    id: 'feedback-config',
    group: 'feedback',
    title: 'Feedback settings',
    summary: 'Defaults, email hidden / kinds / max length, and feedback switched off.',
    surfaces: ['feedback'],
    cases: feedbackCases(),
  },
  {
    id: 'feedback-send',
    group: 'feedback',
    title: 'Send with a screenshot',
    summary: 'Preview shows everything sent; the screenshot goes as a base64 attachment.',
    surfaces: ['feedback'],
    cases: [
      harness({
        id: 'ok',
        label: 'endpoint OK',
        manifest: feedbackManifest,
        transport: 'ok',
        expect: { feedback: { steps: [{ draft: { message: 'Export button does nothing', screenshot: true }, expect: { status: 'sent', pending: 0, requests: 1 } }] } },
      }),
    ],
  },
  {
    id: 'feedback-offline',
    group: 'feedback',
    title: 'Offline queue',
    summary: 'No network: the report is queued, backs off, and goes out on flush once online.',
    surfaces: ['feedback'],
    keepStorage: true,
    cases: [
      harness({
        id: 'offline',
        label: 'offline, then online',
        manifest: feedbackManifest,
        transport: 'offline',
        expect: {
          feedback: {
            steps: [
              { draft: { message: 'Crash on export' }, expect: { status: 'queued', pending: 1, requests: 1 } },
              { flush: true, expect: { pending: 1, requests: 1 } },
              { transport: 'ok', advanceMinutes: 60, flush: true, expect: { pending: 0, requests: 2 } },
            ],
          },
        },
      }),
    ],
  },
  {
    id: 'feedback-429',
    group: 'feedback',
    title: 'Rate limited (429): retry',
    summary: '429 is temporary: the report stays queued and is sent on a later flush.',
    surfaces: ['feedback'],
    cases: [
      harness({
        id: '429',
        label: '429, then OK',
        manifest: feedbackManifest,
        transport: '429',
        expect: {
          feedback: {
            steps: [
              { draft: { message: 'Sync is slow' }, expect: { status: 'queued', pending: 1, requests: 1 } },
              { advanceMinutes: 60, flush: true, expect: { pending: 1, requests: 2 } },
              { transport: 'ok', advanceMinutes: 60, flush: true, expect: { pending: 0, requests: 3 } },
            ],
          },
        },
      }),
    ],
  },
  {
    id: 'feedback-drop',
    group: 'feedback',
    title: 'Too large (413) / bad type (415): drop',
    summary: 'A 4xx is final: the report fails at once and leaves the queue.',
    surfaces: ['feedback'],
    cases: (['413', '415'] as const).map((code) =>
      harness({
        id: code,
        label: `HTTP ${code}`,
        manifest: feedbackManifest,
        transport: code,
        expect: {
          feedback: {
            steps: [
              { draft: { message: 'Here is a huge screenshot', screenshot: true }, expect: { status: 'failed', pending: 0, requests: 1 } },
              { advanceMinutes: 60, flush: true, expect: { pending: 0, requests: 1 } },
            ],
          },
        },
      }),
    ),
  },
  {
    id: 'feedback-on-error',
    group: 'feedback',
    title: 'Ask after an error',
    summary: 'feedback.onError: an error raises a prompt; the report links its type and Sentry event, never the message.',
    surfaces: ['feedback'],
    cases: [
      harness({
        id: 'on',
        label: 'onError on',
        manifest: { schemaVersion: 1, feedback: { onError: true } },
        transport: 'ok',
        expect: {
          feedback: {
            config: { onError: true },
            steps: [
              {
                error: { name: 'TypeError', message: "Cannot read 'total' of undefined", eventId: 'evt-1' },
                expect: { raised: true, prompt: 'error', pending: 0, requests: 0 },
              },
              {
                draft: { message: 'It crashed when I tapped Export' },
                expect: {
                  status: 'sent',
                  pending: 0,
                  requests: 1,
                  prompt: null,
                  context: { trigger: 'error', 'error.name': 'TypeError', 'sentry.event': 'evt-1' },
                },
              },
              {
                draft: { message: 'An unrelated idea', kind: 'idea' },
                expect: { status: 'sent', pending: 0, requests: 2, context: { trigger: null, 'error.name': null } },
              },
            ],
          },
        },
      }),
      harness({
        id: 'off',
        label: 'onError off',
        manifest: feedbackManifest,
        transport: 'ok',
        expect: {
          feedback: {
            config: { onError: false },
            steps: [
              { error: { name: 'TypeError', message: 'boom' }, expect: { raised: false, prompt: null, pending: 0, requests: 0 } },
              { draft: { message: 'Something broke' }, expect: { status: 'sent', pending: 0, requests: 1, context: { trigger: null, 'sentry.event': null } } },
            ],
          },
        },
      }),
      harness({
        id: 'rate-limit',
        label: 'one prompt per 5 min',
        manifest: { schemaVersion: 1, feedback: { onError: true } },
        transport: 'ok',
        expect: {
          feedback: {
            steps: [
              { error: { name: 'TypeError', message: 'first' }, expect: { raised: true, prompt: 'error', pending: 0 } },
              { dismiss: true, error: { name: 'TypeError', message: 'again' }, expect: { raised: false, prompt: null, pending: 0 } },
              { advanceMinutes: 4, error: { name: 'TypeError', message: 'still looping' }, expect: { raised: false, prompt: null, pending: 0 } },
              { advanceMinutes: 1, error: { name: 'RangeError', message: 'later', eventId: 'evt-2' }, expect: { raised: true, prompt: 'error', pending: 0 } },
              {
                draft: { message: 'Crashed twice' },
                expect: { status: 'sent', pending: 0, requests: 1, context: { 'error.name': 'RangeError', 'sentry.event': 'evt-2' } },
              },
            ],
          },
        },
      }),
    ],
  },
  {
    id: 'feedback-validation',
    group: 'feedback',
    title: 'Form validation',
    summary: 'Empty, too long, email required, invalid email, then a valid report.',
    surfaces: ['feedback'],
    cases: [
      harness({
        id: 'required-email',
        label: 'email required, 40 chars',
        manifest: { schemaVersion: 1, feedback: { email: 'required', maxLength: 40, kinds: ['bug', 'idea'] } },
        transport: 'ok',
        expect: {
          feedback: {
            config: { email: 'required', maxLength: 40, kinds: ['bug', 'idea'] },
            steps: [
              { draft: { message: '' }, expect: { status: 'invalid:empty', pending: 0, requests: 0 } },
              { draft: { message: 'x'.repeat(41), email: 'me@example.com' }, expect: { status: 'invalid:too_long', pending: 0, requests: 0 } },
              { draft: { message: 'Crash on export' }, expect: { status: 'invalid:email_required', pending: 0, requests: 0 } },
              { draft: { message: 'Crash on export', email: 'not-an-email' }, expect: { status: 'invalid:invalid_email', pending: 0, requests: 0 } },
              { draft: { message: 'Crash on export', email: 'me@example.com', kind: 'idea' }, expect: { status: 'sent', pending: 0, requests: 1 } },
            ],
          },
        },
      }),
    ],
  },

  // ── threads ─────────────────────────────────────────────────────────────────────────────
  {
    id: 'threads',
    group: 'threads',
    title: 'Reply threads',
    summary: 'The endpoint returns a thread token; a fake ThreadSource answers in markdown; reply and mark read.',
    surfaces: ['feedback', 'threads'],
    keepStorage: true,
    cases: [
      harness({
        id: 'thread',
        label: 'one thread',
        manifest: feedbackManifest,
        transport: 'ok',
        expect: {
          feedback: { steps: [{ draft: { message: 'Can I export to PDF?', kind: 'question' }, expect: { status: 'sent', pending: 0, requests: 1 } }] },
          threads: { count: 1, unread: 1 },
        },
      }),
    ],
  },

  // ── dismissals and freshness ────────────────────────────────────────────────────────────
  {
    id: 'dismiss-per-key',
    group: 'dismissal',
    title: 'Dismissal memory per prompt key',
    summary: '"Later" hides this text for this target; new text for the same target prompts again; required ignores it.',
    surfaces: ['update'],
    keepStorage: true,
    cases: [
      harness({
        id: 'v1',
        label: 'text v1',
        manifest: versionText('Version 2.0 is ready', 'Faster sync.'),
        expect: { update: { outcome: 'recommended', reason: 'below_latest', target: '2.0.0' }, title: 'Version 2.0 is ready' },
      }),
      harness({
        id: 'v2',
        label: 'text v2, same target',
        manifest: versionText('Version 2.0: offline export', 'Now works offline.'),
        expect: { update: { outcome: 'recommended', reason: 'below_latest', target: '2.0.0' }, title: 'Version 2.0: offline export' },
      }),
      harness({
        id: 'required',
        label: 'required, same text',
        manifest: {
          schemaVersion: 1,
          platforms: { ios: { minimum: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1', message: { en: { title: 'Version 2.0 is ready', body: 'Faster sync.' } } } },
        },
        expect: { update: { outcome: 'required', reason: 'below_minimum', target: '2.0.0' }, title: 'Version 2.0 is ready' },
      }),
    ],
  },
  {
    id: 'freshest-text',
    group: 'dismissal',
    title: 'Freshest text first',
    summary: 'Cached manifest on launch: blocking shows at once; anything else waits for this launch\'s load.',
    surfaces: ['update'],
    cases: [
      harness({
        id: 'recommended',
        label: 'recommended waits',
        cached: versionText('Update to 2.0 (old text)', 'Cached.'),
        configDelayMs: 1200,
        manifest: versionText('Update to 2.0 with offline export', 'Fresh.'),
        expect: { update: { outcome: 'recommended', reason: 'below_latest', target: '2.0.0' }, title: 'Update to 2.0 with offline export' },
      }),
      harness({
        id: 'required',
        label: 'required shows at once',
        cached: { schemaVersion: 1, platforms: { ios: { minimum: '2.0.0', message: { en: { title: 'Version 1.4 has stopped working' } } } } },
        configDelayMs: 4000,
        manifest: { schemaVersion: 1, platforms: { ios: { minimum: '2.0.0', message: { en: { title: 'Version 1.4 has stopped working' } } } } },
        expect: { update: { outcome: 'required', reason: 'below_minimum', target: '2.0.0' }, title: 'Version 1.4 has stopped working' },
      }),
    ],
  },

  // ── locales ─────────────────────────────────────────────────────────────────────────────
  {
    id: 'locale-pick',
    group: 'locale',
    title: 'Message locale',
    summary: 'Exact locale, then language, then en, then the first entry (spec §10), for updates and notices.',
    surfaces: ['update', 'notices', 'locale'],
    cases: (
      [
        ['en', 'Update available'],
        ['de', 'Update verfügbar'],
        ['de-AT', 'Update verfügbar'],
        ['ru', 'Доступно обновление'],
        ['ro', 'Actualizare disponibilă'],
        ['fr-FR', 'Update available'],
      ] as const
    ).map(([locale, title]) =>
      harness({
        id: locale,
        label: locale,
        manifest: localizedManifest,
        device: { ...IOS, locale },
        expect: { update: { outcome: 'recommended', reason: 'below_latest', target: '2.0.0' }, notices: ['hello'], title },
      }),
    ),
  },

  // ── appearance ──────────────────────────────────────────────────────────────────────────
  {
    id: 'appearance',
    group: 'appearance',
    title: 'Dark, light, large text',
    summary: 'A markdown banner and a markdown sheet: pick the theme on the scenario list, the text size in iOS Settings.',
    surfaces: ['update', 'notices'],
    cases: [
      harness({
        id: 'all',
        label: 'banner + sheet',
        manifest: {
          ...markdownUpdate(),
          notices: [{ id: 'whats-new', style: 'sheet', format: 'markdown', text: { en: { title: "What's new", body: TEN_FIXES } } }],
        },
        expect: { update: { outcome: 'recommended', reason: 'below_latest', target: '2.0.0', format: 'markdown' }, notices: ['whats-new'], title: 'Version 2.0 is here' },
      }),
    ],
  },
];

export const scenario = (id: string) => SCENARIOS.find((s) => s.id === id);
