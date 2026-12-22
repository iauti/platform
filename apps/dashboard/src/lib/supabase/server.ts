import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from '../database.types';
import { supabaseEnv } from './env';

/** Supabase as the signed-in team member (RLS applies). Server components, actions, routes. */
export async function supabaseServer() {
  const store = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient<Database, 'appops'>(url, key, {
    db: { schema: 'appops' },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server components cannot set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}

export type AppOpsClient = Awaited<ReturnType<typeof supabaseServer>>;
