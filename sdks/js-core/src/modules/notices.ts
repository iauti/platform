import { evaluateNotices, pickText } from '../evaluate';
import type { Notice } from '../manifest';
import { derived, type Module } from '../runtime';
import { createStore, type Store } from '../store';

export interface NoticesApi {
  active$: Store<Notice[]>;
  get(): Notice[];
  dismiss(id: string): Promise<void>;
  /** A notice's text in the device locale. */
  text(notice: Notice): { title?: string; body?: string; action?: string } | undefined;
}

export function notices(): Module<'notices', NoticesApi> {
  return {
    key: 'notices',
    create(rt) {
      const dismissed$ = createStore<string[]>([]);
      const seen = new Set<string>();
      const active$ = derived([rt.manifest$, rt.facts$, rt.started$, dismissed$], () =>
        rt.started$.get()
          ? evaluateNotices(rt.manifest$.get(), rt.context(), rt.facts$.get(), dismissed$.get())
          : [],
      );
      active$.subscribe((list) => {
        for (const n of list)
          if (!seen.has(n.id)) {
            seen.add(n.id);
            rt.emit('onNotice', { id: n.id, ...(n.style ? { style: n.style } : {}) });
          }
      });
      const api = {
        active$,
        get: () => active$.get(),
        async dismiss(id: string) {
          const notice = active$.get().find((n) => n.id === id);
          if (notice && notice.dismissible === false) return;
          const next = [...new Set([...dismissed$.get(), id])];
          dismissed$.set(next);
          await rt.storage.set('notices.dismissed', next);
        },
        text: (notice: Notice) => pickText(notice.text, rt.started$.get() ? rt.info().locale : undefined),
        _init: async () => dismissed$.set((await rt.storage.get<string[]>('notices.dismissed')) ?? []),
      };
      return api;
    },
    async start(api) {
      await (api as NoticesApi & { _init(): Promise<void> })._init();
    },
  };
}
