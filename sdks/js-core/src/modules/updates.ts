import { evaluateUpdate, pickText, type UpdateResult } from '../evaluate';
import { derived, type Module, type Runtime } from '../runtime';
import { createStore, type Store } from '../store';

export interface UpdateState extends UpdateResult {
  /** The user chose "later" on this recommended target. */
  dismissed: boolean;
  /** `required` or `block`: the app should not continue. */
  blocking: boolean;
  /** Whether to show something now: blocking, or not dismissed. */
  visible: boolean;
}

export interface UpdatesApi {
  state$: Store<UpdateState>;
  get(): UpdateState;
  /** Re-evaluate, with a store version lookup when a StoreVersionSource is installed. */
  check(): Promise<UpdateState>;
  /** "Later" on a recommended update: hidden until the target version changes. */
  dismiss(): Promise<void>;
  /** Open the store page (or the rule's url). */
  openStore(): Promise<void>;
  /** Title / body / action in the device locale. */
  text(): { title?: string; body?: string; action?: string } | undefined;
}

const NOT_STARTED: UpdateResult = { outcome: 'none', reason: 'no_manifest' };

export function updates(): Module<'updates', UpdatesApi> {
  return {
    key: 'updates',
    create(rt: Runtime) {
      const storeVersion$ = createStore<string | null | undefined>(undefined);
      const dismissed$ = createStore<string | null>(null);
      let lastOutcome: string | undefined;
      const compute = (): UpdateState => {
        const result = rt.started$.get()
          ? evaluateUpdate(rt.manifest$.get(), rt.context(), rt.facts$.get(), {
              storeVersion: storeVersion$.get() ?? null,
            })
          : NOT_STARTED;
        const blocking = result.outcome === 'required' || result.outcome === 'block';
        const dismissed =
          result.outcome === 'recommended' && dismissed$.get() === (result.target ?? '*');
        return { ...result, dismissed, blocking, visible: result.outcome !== 'none' && !dismissed };
      };
      const state$ = derived([rt.manifest$, rt.facts$, rt.started$, storeVersion$, dismissed$], compute);
      state$.subscribe((s) => {
        const key = `${s.outcome}|${s.ruleId ?? ''}|${s.target ?? ''}`;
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
          if (s.outcome !== 'recommended') return;
          dismissed$.set(s.target ?? '*');
          await rt.storage.set('update.dismissed', s.target ?? '*');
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
          dismissed$.set(await rt.storage.get<string>('update.dismissed'));
          rt.manifest$.subscribe(() => void lookUpStore());
        },
      } as UpdatesApi & { _init(): Promise<void> };
    },
    async start(api) {
      await (api as UpdatesApi & { _init(): Promise<void> })._init();
    },
  };
}
