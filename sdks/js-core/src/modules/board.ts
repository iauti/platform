import type { Idea } from '../plugin';
import type { Module } from '../runtime';
import { createStore, type Store } from '../store';

export interface BoardApi {
  ideas$: Store<Idea[]>;
  /** Load the ideas; voter identity is the hashed install id, never a person. */
  refresh(): Promise<Idea[]>;
  vote(ideaId: string): Promise<boolean>;
  unvote(ideaId: string): Promise<boolean>;
  propose(idea: { title: string; body?: string }): Promise<Idea | null>;
}

export function board(): Module<'board', BoardApi> {
  return {
    key: 'board',
    requires: ['boardSource'],
    create(rt) {
      const ideas$ = createStore<Idea[]>([]);
      const voter = () => rt.context().installHash ?? 'anonymous';
      const source = () => rt.port('boardSource');
      const act = async (where: string, fn: () => Promise<void>) => {
        try {
          await fn();
          await api.refresh();
          return true;
        } catch (err) {
          rt.error(where, err, source()?.name);
          return false;
        }
      };
      const api: BoardApi = {
        ideas$,
        async refresh() {
          const s = source();
          if (!s || !rt.started$.get()) return ideas$.get();
          const list = await rt.within(10_000, (async () => s.list(voter()))(), ideas$.get(), 'board.list', s.name);
          ideas$.set(list);
          return list;
        },
        vote: (id) => act('board.vote', async () => source()?.vote(id, voter())),
        unvote: (id) => act('board.unvote', async () => source()?.unvote(id, voter())),
        async propose(idea) {
          const s = source();
          if (!s?.propose || !idea.title.trim()) return null;
          try {
            const created = await s.propose(idea, voter());
            await api.refresh();
            return created;
          } catch (err) {
            rt.error('board.propose', err, s.name);
            return null;
          }
        },
      };
      return api;
    },
  };
}
