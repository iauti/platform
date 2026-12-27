/**
 * Headless feedback and notices: the state and actions a form, a thread, the trigger question and
 * the notice overlays need, with no UI and no copy. Draw them in your own components and words;
 * every rule (which screenshot, which kind, unread replies, who may dismiss) lives here.
 */
import { useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Linking } from 'react-native';
import {
  capturesScreenForOffer,
  createStore,
  promptScreenshot,
  startingKind,
  SubmitResultFactory,
  unreadReplies,
  type Attachment,
  type FeedbackApi,
  type FeedbackConfig,
  type FeedbackKind,
  type FeedbackPrompt,
  type Notice,
  type NoticesApi,
  type Store,
  type SubmitResult,
  type Thread,
  type ThreadMessage,
} from '@iauti/platform';
import {
  PlatformContext,
  useFeedbackConfig,
  useFeedbackPrompt,
  useFeedbackSwitches,
  useFeedbackTrigger,
  useNotices,
  usePendingReports,
  usePlatform,
  useStore,
} from './react';

/**
 * The screen as it was when a trigger with `screenshot: 'offer'` fired, captured before the
 * question or the form covered it. `useFeedbackForm` offers it; it is sent only if the user
 * switches it on. (`attach` captures come with the prompt itself.)
 */
export const offeredScreenshot$ = createStore<Attachment | null>(null);

const NO_THREADS: Thread[] = [];
const noop = () => () => undefined;

/** A store's value, or `fallback` while there is none (no provider, no feedback module). */
function useOptionalStore<T>(store: Store<T> | null | undefined, fallback: T): T {
  const subscribe = useCallback((listener: () => void) => (store ? store.subscribe(() => listener()) : noop()), [store]);
  return useSyncExternalStore(subscribe, () => (store ? store.get() : fallback), () => (store ? store.get() : fallback));
}

/** The app's "Send feedback" entry. */
export interface FeedbackEntry {
  /** Whether the feedback screen takes it: the manifest turns feedback on, or there are past conversations. */
  available: boolean;
  /** Team replies not read yet, for a badge. */
  unread: number;
}

/**
 * Your settings row's state: whether to show "Send feedback", and the unread-replies badge. Works
 * outside `PlatformProvider` and without the feedback module (then nothing is available).
 */
export function useFeedbackEntry(): FeedbackEntry {
  const feedback = (useContext(PlatformContext) as { feedback?: FeedbackApi } | null)?.feedback;
  const config = useOptionalStore<FeedbackConfig | null>(feedback?.config$, null);
  const threads = useOptionalStore(feedback?.threads$, NO_THREADS);
  // Past conversations stay reachable even when the manifest stops taking new reports.
  return { available: Boolean(config?.enabled) || threads.length > 0, unread: unreadReplies(threads) };
}

/** How the app answers a trigger. */
export interface FeedbackPromptsOptions {
  /** Whether your form is on screen now: then the trigger is ignored (no second form, no question). */
  isFormOpen(): boolean;
  /** Open your feedback form (it reads the prompt through `useFeedbackForm`). */
  openForm(): void;
  /**
   * For `action: 'ask'`: ask in your own words (an Alert: "Something went wrong. Tell us what
   * happened?" for `trigger: 'error'`). Resolve true to open the form, false for "later".
   */
  ask(prompt: FeedbackPrompt): Promise<boolean>;
}

/**
 * Answers every feedback trigger (manifest `feedback.triggers`: a shake, a system screenshot, an
 * error): `form` opens your form at once, `ask` asks first through `ask`. With `screenshot:
 * 'offer'` the screen is captured before anything covers it. Mount once, near the root.
 */
export function useFeedbackPrompts(options: FeedbackPromptsOptions): void {
  const feedback = usePlatform().feedback as FeedbackApi | undefined;
  const latest = useRef(options);
  latest.current = options;
  useFeedbackTrigger((prompt) => {
    if (!feedback || latest.current.isFormOpen()) return;
    void (async () => {
      const offered = capturesScreenForOffer(prompt) ? await feedback.captureScreen().catch(() => null) : null;
      const open = () => {
        offeredScreenshot$.set(offered);
        latest.current.openForm();
      };
      switch (prompt.action) {
        case 'form':
          return open();
        case 'ask': {
          const yes = await latest.current.ask(prompt).catch(() => false);
          if (yes) open();
          else feedback.dismissPrompt();
        }
      }
    })();
  });
}

/** What a feedback form edits and shows. Map `result` to your own words. */
export interface FeedbackFormState {
  config: FeedbackConfig;
  kind: FeedbackKind | undefined;
  setKind(kind: FeedbackKind): void;
  message: string;
  setMessage(message: string): void;
  email: string;
  setEmail(email: string): void;
  /** The screen captured when a trigger fired; null when there is none. */
  screenshot: Attachment | null;
  attachScreenshot: boolean;
  setAttachScreenshot(on: boolean): void;
  /** The shake, screenshot or error that opened the form, if any. */
  prompt: FeedbackPrompt | null;
  /** Whether to show a "shake your phone to report" tip: shaking is on, the user kept it on, no trigger opened the form. */
  shakeHint: boolean;
  /** Reports waiting in the offline queue. */
  pending: number;
  sending: boolean;
  /** The last send's outcome (`sent`, `queued`, `invalid` with its error, `failed`), null before one. */
  result: SubmitResult | null;
  send(): void;
}


/**
 * Your feedback form's state: the draft, the kind (starting on the trigger's), the screenshot a
 * trigger brought (attached for `attach`, offered for `offer`, removable either way), send and
 * its outcome. Leaving without sending answers the prompt and drops the screenshot.
 */
export function useFeedbackForm(): FeedbackFormState {
  const feedback = usePlatform().feedback as FeedbackApi;
  const config = useFeedbackConfig();
  const pending = usePendingReports();
  const prompt = useFeedbackPrompt();
  const offered = useStore(offeredScreenshot$);
  const { switches } = useFeedbackSwitches();
  const start = promptScreenshot(prompt, offered);
  const [kind, setKind] = useState<FeedbackKind | undefined>(() => startingKind(prompt, config.kinds));
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [attachScreenshot, setAttachScreenshot] = useState(start.attached);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const sent = useRef(false);

  // A new prompt (another trigger while the form is open) brings its own screenshot.
  useEffect(() => setAttachScreenshot(start.attached), [start.screenshot, start.attached]);
  useEffect(
    () => () => {
      offeredScreenshot$.set(null);
      if (!sent.current) feedback.dismissPrompt();
    },
    [feedback],
  );
  // Replies may have come since the last start; queued reports may go out now.
  useEffect(() => {
    void feedback.refreshThreads().catch(() => undefined);
    void feedback.flush().catch(() => undefined);
  }, [feedback]);
  useEffect(() => {
    if (!kind || !config.kinds.includes(kind)) setKind(startingKind(prompt, config.kinds));
  }, [config.kinds, kind, prompt]);

  const screenshot = start.screenshot;
  const send = useCallback(() => {
    setSending(true);
    setResult(null);
    const trimmedEmail = email.trim();
    void feedback
      .submit({
        message,
        ...(kind ? { kind } : {}),
        ...(config.email !== 'hidden' && trimmedEmail ? { email: trimmedEmail } : {}),
        ...(screenshot && attachScreenshot ? { attachments: [screenshot] } : {}),
      })
      .then((outcome) => {
        setResult(outcome);
        if (outcome.status !== 'sent' && outcome.status !== 'queued') return;
        sent.current = true;
        setMessage('');
        offeredScreenshot$.set(null);
      })
      .catch(() => setResult(SubmitResultFactory.failed(''))) // threw before any sink took it: no report id
      .finally(() => setSending(false));
  }, [feedback, message, kind, email, config.email, screenshot, attachScreenshot]);

  return {
    config,
    kind,
    setKind,
    message,
    setMessage,
    email,
    setEmail,
    screenshot,
    attachScreenshot,
    setAttachScreenshot,
    prompt,
    shakeHint: config.shake && !prompt && switches.find((t) => t.trigger === 'shake')?.on !== false,
    pending,
    sending,
    result,
    send,
  };
}

/** One conversation with the team: its messages (oldest first) and the reply box. */
export interface FeedbackThreadState {
  /** Null while loading. */
  messages: ThreadMessage[] | null;
  reply: string;
  setReply(reply: string): void;
  sending: boolean;
  /** The last reply did not go out. */
  failed: boolean;
  send(): void;
}

const byTime = (a: ThreadMessage, b: ThreadMessage) => a.at.localeCompare(b.at);

/** One conversation: loaded again when new replies arrive, marked read once loaded. */
export function useFeedbackThread(thread: Thread): FeedbackThreadState {
  const feedback = usePlatform().feedback as FeedbackApi;
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const { token, unread } = thread;

  const load = useCallback(async () => {
    const list = await feedback.messages(token).catch(() => null);
    if (!list) return;
    setMessages([...list].sort(byTime));
    await feedback.markRead(token).catch(() => undefined);
  }, [feedback, token]);

  useEffect(() => {
    void load();
  }, [load, unread]);

  const send = useCallback(() => {
    const body = reply.trim();
    if (!body) return;
    setSending(true);
    setFailed(false);
    void feedback
      .reply(token, body)
      .catch(() => false)
      .then(async (ok) => {
        if (!ok) return setFailed(true);
        setReply('');
        await load();
      })
      .finally(() => setSending(false));
  }, [feedback, token, reply, load]);

  return { messages, reply, setReply, sending, failed, send };
}

/** A notice ready to draw: its text in the app's language and what the user may do with it. */
export interface NoticeItem {
  notice: Notice;
  text: ReturnType<NoticesApi['text']>;
  /** Opens its link; absent when it has none. */
  open?(): void;
  /** Absent when the manifest says it may not be dismissed. */
  dismiss?(): void;
}

/** The notice shown as a page sheet: closing it dismisses it, or hides it for this run when it may not be. */
export interface NoticeSheetItem extends NoticeItem {
  dismissible: boolean;
  close(): void;
}

/** The notices to draw now: banners, and at most one page sheet. */
export interface NoticeOverlays {
  banners: NoticeItem[];
  sheet: NoticeSheetItem | null;
}

const openLink = (url: string) => void Linking.openURL(url).catch(() => undefined);

/**
 * The manifest's notices split for drawing: banners (`style` other than `sheet`) and the first page
 * sheet. A notice that may not be dismissed gets no `dismiss`; as a sheet it closes for this run only.
 */
export function useNoticeOverlays(): NoticeOverlays {
  const { notices, dismiss, text } = useNotices();
  const [hiddenSheet, setHiddenSheet] = useState<string | null>(null);
  const toItem = (notice: Notice): NoticeItem => {
    const url = notice.url;
    return {
      notice,
      text: text(notice),
      ...(url ? { open: () => openLink(url) } : {}),
      ...(notice.dismissible === false ? {} : { dismiss: () => void dismiss(notice.id) }),
    };
  };
  const sheet = notices.find((n) => n.style === 'sheet' && n.id !== hiddenSheet);
  const dismissible = sheet?.dismissible !== false;
  return {
    banners: notices.filter((n) => n.style !== 'sheet').map(toItem),
    sheet: sheet
      ? {
          ...toItem(sheet),
          dismissible,
          close: () => (dismissible ? void dismiss(sheet.id) : setHiddenSheet(sheet.id)),
        }
      : null,
  };
}
