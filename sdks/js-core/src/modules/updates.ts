import { evaluateUpdate, pickText, updatePromptKey, UpdateResultFactory, type UpdateResult } from '../evaluate';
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
  /** `required` or `block`: the app should not continue. */
  blocking: boolean;
  /**
   * This launch's manifest load has finished (fresh, not modified, failed or timed out), so the
   * decision and its text are the freshest this launch will get for now.
   */
  settled: boolean;
  /**
   * Whether to show something now: blocking at once (from the cached manifest too); anything
   * else once `settled` and not dismissed, so a prompt never shows text a fresher manifest is
   * about to replace.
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
  /** Open the store page (or the rule's url). */
  openStore(): Promise<void>;
  /** Title / body / action in the device locale. */
  text(): { title?: string; body?: string; action?: string } | undefined;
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
      let lastOutcome: string | undefined;
      const compute = (): UpdateState => {
        const result = rt.started$.get()
          ? evaluateUpdate(rt.manifest$.get(), rt.context(), rt.facts$.get(), {
              storeVersion: storeVersion$.get() ?? null,
            })
          : NOT_STARTED;
        const blocking = result.outcome === 'required' || result.outcome === 'block';
        const promptKey = updatePromptKey(result);
        const dismissed = result.outcome === 'recommended' && !!promptKey && dismissed$.get().includes(promptKey);
        const settled = rt.configSettled$.get();
        return {
          ...result,
          ...(promptKey ? { promptKey } : {}),
          dismissed,
          blocking,
          settled,
          visible: blocking || (result.outcome !== 'none' && !dismissed && settled),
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

      const lookUpStore = async () => {
        const source = rt.port('storeVersion');
        const s = state$.get();
        if (!source || (s.outcome !== 'recommended' && s.outcome !== 'required')) return;
        const version = await rt.within(
          rt.timeouts.storeVersion,
          (async () => source.latestVersion(rt.info()))(),
          null,
          'storeVersion',
          source.name,
        );
        storeVersion$.set(version);
      };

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
          const url = s.url ?? s.storeUrl;
          const open = rt.port('platform')?.openUrl;
          if (url && open) await open(url);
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
