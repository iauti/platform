/** The plugin API: ports a plugin can fill, facts it can add, hooks it can listen on. */
import type { UpdateResult, ReviewReason } from './evaluate';
import type { FeedbackKind, FeedbackTrigger, Facts, Manifest, Notice } from './manifest';

/** Bumped only on a breaking change to anything in this file. */
export const PLUGIN_API_VERSION = 1;

export interface AppInfo {
  /** Your app id in IAUTI Platform (the manifest's `app`). */
  app: string;
  platform: string;
  version: string;
  build?: number;
  osVersion?: string;
  locale?: string;
  region?: string;
  installSource?: string;
  /** iOS bundle id / Android package name, for store lookups. */
  bundleId?: string;
  /**
   * The App Store's numeric app id (`6836793095` in `apps.apple.com/app/id6836793095`). Lets
   * Update open the store page when the manifest has no `storeUrl`.
   */
  appStoreId?: string;
}

export interface KeyValueStorage {
  get(key: string): Promise<string | null> | string | null;
  set(key: string, value: string): Promise<void> | void;
  remove(key: string): Promise<void> | void;
}

export interface Attachment {
  filename: string;
  contentType: string;
  /** Base64. Dropped for sinks that do not accept attachments, or replaced by `url` after upload. */
  data?: string | null;
  url?: string | null;
  bytes?: number;
}

/** The decoded size of base64 `data`, in bytes. */
export const base64Bytes = (data: string): number => Math.floor((data.length * 3) / 4);

export class AttachmentFactory {
  /** A screen capture: base64 JPEG `data`, as the platform plugins capture it. */
  static screenshot(data: string): Attachment {
    return { filename: 'screen.jpg', contentType: 'image/jpeg', data, bytes: base64Bytes(data) };
  }
}

/** What the device can do. React Native, Swift and Kotlin each ship one. */
export interface PlatformPort {
  info(): Promise<Omit<AppInfo, 'app'>> | Omit<AppInfo, 'app'>;
  storage: KeyValueStorage;
  randomId?(): string;
  openUrl?(url: string): Promise<void>;
  captureScreen?(): Promise<Attachment | null>;
  onShake?(listener: () => void): () => void;
  /**
   * Calls back when the user takes a system screenshot (iOS; Android 14+). Returns an unsubscribe.
   * Leave it out where the platform cannot tell: the `screenshot` trigger then never fires.
   */
  onScreenshot?(listener: () => void): () => void;
}

/** Where the manifest comes from: a URL, Firebase Remote Config, a Supabase bucket… */
export interface ConfigSource {
  name: string;
  /** The manifest as JSON text or a parsed object; `null` when there is none. Throw on errors. */
  load(info: AppInfo): Promise<unknown>;
}

/** Which version the store serves now, so nobody is sent to an update that is not live yet. */
export interface StoreVersionSource {
  name: string;
  latestVersion(info: AppInfo): Promise<string | null>;
}

export interface ReportApp {
  id: string;
  platform: string;
  version: string;
  build?: number;
  osVersion?: string;
  locale?: string;
  /** Where this build came from (`appstore`, `testflight`, `play`, `sideload`, `dev`…). */
  installSource?: string;
}

/** Builds a report's `app` from the running app's info, leaving out what it does not know. */
export class ReportAppFactory {
  static of(info: AppInfo): ReportApp {
    return {
      id: info.app,
      platform: info.platform,
      version: info.version,
      ...(info.build !== undefined ? { build: info.build } : {}),
      ...(info.osVersion ? { osVersion: info.osVersion } : {}),
      ...(info.locale ? { locale: info.locale } : {}),
      ...(info.installSource ? { installSource: info.installSource } : {}),
    };
  }
}

/** The update decision the app was under when the report was written. */
export interface ReportUpdate {
  ruleId?: string;
  outcome: string;
  manifestVersion?: number;
}

export class ReportUpdateFactory {
  /** The decision's outcome and rule, and the manifest version it came from. */
  static of(update: Pick<UpdateResult, 'outcome' | 'ruleId'>, manifestVersion?: number): ReportUpdate {
    return {
      outcome: update.outcome,
      ...(update.ruleId ? { ruleId: update.ruleId } : {}),
      ...(manifestVersion !== undefined ? { manifestVersion } : {}),
    };
  }
}

/** Spec §11. Everything here was shown to the user before sending. */
export interface FeedbackReport {
  id: string;
  kind: FeedbackKind;
  message: string;
  email: string | null;
  context: Record<string, string>;
  attachments: Attachment[];
  app: ReportApp;
  update?: ReportUpdate;
  createdAt: string;
}

/** What the runtime knows about the sender, kept out of the report itself (it is not shown to the user). */
export interface SinkMeta {
  /** The same random install id check-ins send, so a backend can link the report to its install. */
  installId?: string;
}

export interface SinkResult {
  /** Lets the app show replies later (ThreadSource). */
  threadToken?: string;
}

export class SinkResultFactory {
  /** The backend opened a reply thread for the report. */
  static threaded(threadToken: string): SinkResult {
    return { threadToken };
  }

  /** Delivered, with no reply thread. */
  static unthreaded(): SinkResult {
    return {};
  }

  /** `threaded` when the backend answered with a token, else `unthreaded`. */
  static of(threadToken: string | null | undefined): SinkResult {
    return threadToken ? SinkResultFactory.threaded(threadToken) : SinkResultFactory.unthreaded();
  }
}

export interface FeedbackSink {
  name: string;
  /** Default true. When false, attachments are removed before `submit`. */
  acceptsAttachments?: boolean;
  /** Throw `retryable(error)` to have the offline queue try again; any other error is final. */
  submit(report: FeedbackReport, meta?: SinkMeta): Promise<SinkResult | void>;
}

/** Uploads attachments once, before the sinks see the report; sinks then get `url`s. */
export interface AttachmentStore {
  name: string;
  upload(attachment: Attachment, report: { id: string; app: ReportApp }): Promise<{ url: string }>;
}

export interface ThreadMessage {
  id: string;
  from: 'user' | 'team';
  body: string;
  at: string;
}
export interface ThreadSource {
  name: string;
  messages(threadToken: string): Promise<ThreadMessage[]>;
  reply(threadToken: string, body: string): Promise<void>;
}

export interface Idea {
  id: string;
  title: string;
  body?: string;
  status: 'open' | 'planned' | 'in_progress' | 'shipped' | 'closed';
  votes: number;
  voted: boolean;
  shippedIn?: string;
}
export class IdeaFactory {
  /** An idea the voter just proposed: open, with their own vote. */
  static proposed(id: string, title: string): Idea {
    return { id, title, status: 'open', votes: 1, voted: true };
  }
}

export interface BoardSource {
  name: string;
  list(voterId: string): Promise<Idea[]>;
  vote(ideaId: string, voterId: string): Promise<void>;
  unvote(ideaId: string, voterId: string): Promise<void>;
  propose?(idea: { title: string; body?: string }, voterId: string): Promise<Idea>;
}

/** Who this install is, as far as the developer chose to tell (`identify`). */
export interface Identity {
  /** Your own user id. Leave unset for anonymous installs. */
  userId?: string;
  /** Short, flat values: plan, cohort, email if your privacy policy covers it. */
  traits?: Record<string, string | number | boolean | null>;
  /** APNs / FCM / Expo token, so the dashboard can remind outdated installs to update. */
  pushToken?: string;
  /** Which service issued `pushToken`. Optional: the server infers it (spec §13.1). */
  pushTokenType?: PushTokenType;
}

/** The push service a token belongs to (spec §13.1). */
export type PushTokenType = 'apns' | 'fcm' | 'expo';

/** A check-in: what this install runs, so the dashboard can count installs per version. */
export interface PresenceSnapshot {
  installId: string;
  app: ReportApp & { region?: string };
  sessions: number;
  firstSeenAt: string;
  /** The last update decision, so outdated installs can be counted by outcome. */
  update?: { outcome: string; ruleId?: string; target?: string };
  identity?: Identity;
  at: string;
}

/** Receives check-ins (on start, on version change, after `identify`, at most every `interval`). */
export interface PresenceSink {
  name: string;
  report(snapshot: PresenceSnapshot): Promise<void>;
}

export interface ReviewPresenter {
  name: string;
  isAvailable(): Promise<boolean>;
  request(): Promise<void>;
}

/** Ports with one provider each: the last plugin that provides one wins. */
/** What an error source tells the feedback module. Never the message or the stack. */
export interface CapturedError {
  /** The error's type (`TypeError`), when it is a plain identifier. */
  errorName?: string;
  /** The id the error tracker gave the event (a Sentry event id), so the report links to it. */
  eventId?: string;
}

export class CapturedErrorFactory {
  /** An error event: what was thrown (its type, never the message) and the tracker's event id. */
  static event(errorName?: string, eventId?: string): CapturedError {
    return { ...(errorName ? { errorName } : {}), ...(eventId ? { eventId } : {}) };
  }
}

/**
 * Errors another tool captured (Sentry), so `feedback()` can offer a report after one when the
 * manifest sets `feedback.onError`. Subscribed on start; must not change or drop the events.
 */
export interface ErrorSource {
  name: string;
  onError(listener: (error: CapturedError) => void): () => void;
}

export interface SinglePorts {
  platform: PlatformPort;
  configSource: ConfigSource;
  storeVersion: StoreVersionSource;
  attachmentStore: AttachmentStore;
  threadSource: ThreadSource;
  boardSource: BoardSource;
  reviewPresenter: ReviewPresenter;
  presence: PresenceSink;
  errorSource: ErrorSource;
}
export type PortName = keyof SinglePorts | 'feedbackSinks';

export interface Hooks {
  onStart(e: { info: AppInfo }): void;
  onConfig(e: { manifest: Manifest | null; source: 'remote' | 'cache' | 'none' }): void;
  onUpdateOutcome(result: UpdateResult): void;
  onNotice(notice: Pick<Notice, 'id' | 'style'>): void;
  /** The feedback module raised a prompt (`feedback.prompt$`): after a shake, an error or a screenshot. */
  onFeedbackPrompt(e: {
    trigger: FeedbackTrigger;
    action: 'ask' | 'form';
    errorName?: string;
    eventId?: string;
    source?: string;
    /** A screenshot was captured and pre-attached (never the image itself). */
    screenshot?: boolean;
  }): void;
  onReportQueued(e: { id: string; kind: FeedbackKind }): void;
  onReportSent(e: { id: string; sink: string; primary: boolean }): void;
  onReportFailed(e: { id: string; sink: string; willRetry: boolean; error: unknown }): void;
  onReviewMoment(e: { moment: string; shown: boolean; reason: ReviewReason | 'update_pending' | 'unavailable' }): void;
  onError(e: { plugin?: string; where: string; error: unknown }): void;
}

export interface Plugin {
  name: string;
  /** The plugin API this plugin was written against. */
  apiVersion: number;
  provides?: Partial<SinglePorts> & { feedbackSink?: FeedbackSink | FeedbackSink[] };
  /** Values rules can target (`when.facts`). Collected before evaluation, 300 ms budget. */
  facts?: () => Facts | Promise<Facts>;
  /** Extra report context. Shown to the user in the preview, so keep it short and readable. */
  context?: () => Record<string, string> | Promise<Record<string, string>>;
  hooks?: Partial<Hooks>;
}

/** Identity helper with types, and a default apiVersion. */
export function definePlugin(plugin: Omit<Plugin, 'apiVersion'> & { apiVersion?: number }): Plugin {
  return { apiVersion: PLUGIN_API_VERSION, ...plugin };
}

const RETRYABLE = Symbol.for('iauti.platform.retryable');
/** Mark an error as temporary: the report stays in the queue and is sent again later. */
export function retryable(error: unknown): Error {
  const e = error instanceof Error ? error : new Error(String(error));
  (e as Error & { [RETRYABLE]?: true })[RETRYABLE] = true;
  return e;
}
export function isRetryable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && RETRYABLE in error;
}
