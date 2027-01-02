import { evaluateUpdate, pickText, updatePromptKey, UpdateResultFactory, type UpdateResult } from '../evaluate';
import type { MessageText } from '../manifest';
import type { AppInfo } from '../plugin';
import { derived, type Module, type Runtime } from '../runtime';
import { createStore, type Store } from '../store';

export interface UpdateState extends UpdateResult {
  /**
   * Spec §6.1: identifies this prompt (outcome, rule, target and text). Show a one-time prompt
   * once per key: a fresher manifest with new text for the same target gives a new key.
   */
  promptKey?: string;
  /** The user chose "later" on this prompt (same rule, target and text). */
  dismissed: boolean;
  /**
   * `required` or `block`: the app should not continue. With a store source, `required` waits for
   * the store's first answer (at most the store timeout), which may hold it back.
   */
  blocking: boolean;
  /**
   * This launch's manifest load has finished (fresh, not modified, failed or timed out), so the
   * decision and its text are the freshest this launch will get for now.
   */
  settled: boolean;
  /**
   * Whether to show something now: blocking at once (from the cached manifest too); anything
   * else once `settled` and not dismissed, so a prompt never shows text a fresher manifest is
   * about to replace. With a store source, `required` and `recommended` also wait for its first
   * answer, so a prompt does not show and vanish again.
   */
  visible: boolean;
}

export interface UpdatesApi {
  state$: Store<UpdateState>;
  get(): UpdateState;
  /** Re-evaluate, with a store version lookup when a StoreVersionSource is installed. */
  check(): Promise<UpdateState>;
  /** "Later" on a recommended update: hidden until its rule, target or text changes. */
  dismiss(): Promise<void>;
  /**
   * Open the rule's `url`, else the manifest's `storeUrl`, else this app's own store page built
   * from the app info (`storeLinksFor`), trying each link until one opens.
   */
  openStore(): Promise<void>;
  /** Title / body / action in the device locale. */
  text(): MessageText | undefined;
}

/**
 * This app's own store page when the manifest gives no link, best first: iOS / macOS
 * `itms-apps://` then `https://apps.apple.com` (needs `appStoreId`; a bundle id alone cannot
 * address the page), Android `market://` (the Play app) then the Play website (needs `bundleId`).
 */
export function storeLinksFor(info: Pick<AppInfo, 'platform' | 'bundleId' | 'appStoreId'>): string[] {
  if (info.platform === 'ios' || info.platform === 'macos') {
    const id = info.appStoreId?.trim().replace(/^id/i, '');
    return id && /^\d+$/.test(id) ? [`itms-apps://apps.apple.com/app/id${id}`, `https://apps.apple.com/app/id${id}`] : [];
  }
  if (info.platform === 'android') {
    const pkg = info.bundleId?.trim();
    return pkg && /^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/.test(pkg)
      ? [`market://details?id=${pkg}`, `https://play.google.com/store/apps/details?id=${pkg}`]
      : [];
  }
  return [];
}

const NOT_STARTED: UpdateResult = UpdateResultFactory.noManifest();
/** Dismissed prompt keys kept (newest last). */
export const MAX_DISMISSED_UPDATES = 20;
const DISMISSED_KEY = 'update.dismissedKeys';

export function updates(): Module<'updates', UpdatesApi> {
  return {
    key: 'updates',
    create(rt: Runtime) {
      const storeVersion$ = createStore<string | null | undefined>(undefined);
      const dismissed$ = createStore<string[]>([]);
      const isDue = (r: UpdateResult) => r.outcome === 'recommended' || r.outcome === 'required';
      /** The decision still waits for the store's first answer (`undefined` until then). */
      const awaitsStore = (r: UpdateResult) => isDue(r) && storeVersion$.get() === undefined && !!rt.port('storeVersion');
      let lastOutcome: string | undefined;
      const compute = (): UpdateState => {
        const result = rt.started$.get()
          ? evaluateUpdate(rt.manifest$.get(), rt.context(), rt.facts$.get(), {
              storeVersion: storeVersion$.get() ?? null,
            })
          : NOT_STARTED;
        const waiting = awaitsStore(result);
        const blocking = result.outcome === 'block' || (result.outcome === 'required' && !waiting);
        const promptKey = updatePromptKey(result);
        const dismissed = result.outcome === 'recommended' && !!promptKey && dismissed$.get().includes(promptKey);
        const settled = rt.configSettled$.get();
        return {
          ...result,
          ...(promptKey ? { promptKey } : {}),
          dismissed,
          blocking,
          settled,
          visible: blocking || (result.outcome !== 'none' && !dismissed && settled && !waiting),
        };
      };
      const state$ = derived(
        [rt.manifest$, rt.facts$, rt.started$, rt.configSettled$, storeVersion$, dismissed$],
        compute,
      );
      state$.subscribe((s) => {
        const key = s.promptKey ?? `${s.outcome}|${s.reason}`;
        if (key === lastOutcome) return;
        lastOutcome = key;
        if (rt.started$.get()) rt.emit('onUpdateOutcome', s);
      });

      const askStore = async () => {
        const source = rt.port('storeVersion');
        const s = state$.get();
        // Held back by the last answer: ask again, the store may serve the update by now.
        if (!source || !(isDue(s) || s.reason === 'store_not_ready')) return;
        const version = await rt.within(
          rt.timeouts.storeVersion,
          (async () => source.latestVersion(rt.info()))(),
          null,
          'storeVersion',
          source.name,
        );
        storeVersion$.set(version);
      };
      let lookup: Promise<void> | null = null;
      /** One lookup at a time; callers during it share its answer. */
      const lookUpStore = () => {
        lookup ??= askStore().finally(() => {
          lookup = null;
        });
        return lookup;
      };
      // Covers the cached manifest too (none follows a 304), and facts that make an update due.
      state$.subscribe((s) => {
        if (awaitsStore(s)) void lookUpStore();
      });

      return {
        state$,
        get: () => state$.get(),
        async check() {
          state$.recompute();
          await lookUpStore();
          state$.recompute();
          return state$.get();
        },
        async dismiss() {
          const s = state$.get();
          if (s.outcome !== 'recommended' || !s.promptKey) return;
          const keys = [...dismissed$.get().filter((k) => k !== s.promptKey), s.promptKey].slice(-MAX_DISMISSED_UPDATES);
          dismissed$.set(keys);
          await rt.storage.set(DISMISSED_KEY, keys);
        },
        async openStore() {
          const s = state$.get();
          const open = rt.port('platform')?.openUrl;
          if (!open) return;
          const known = s.url ?? s.storeUrl;
          if (known) return open(known);
          const links = rt.started$.get() ? storeLinksFor(rt.info()) : [];
          for (const [i, link] of links.entries()) {
            try {
              return await open(link);
            } catch (err) {
              // No Play app / no handler for the scheme: try the web page next.
              if (i === links.length - 1) throw err;
            }
          }
        },
        text: () => pickText(state$.get().message, rt.started$.get() ? rt.info().locale : undefined),
        // internal, used by start
        _init: async () => {
          const keys = await rt.storage.get<unknown>(DISMISSED_KEY);
          dismissed$.set(Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : []);
          // Before prompt keys (one target, the last dismissal only): its meaning cannot be kept.
          await rt.storage.remove('update.dismissed');
          rt.manifest$.subscribe(() => void lookUpStore());
        },
      } as UpdatesApi & { _init(): Promise<void> };
    },
    async start(api) {
      await (api as UpdatesApi & { _init(): Promise<void> })._init();
    },
  };
}
