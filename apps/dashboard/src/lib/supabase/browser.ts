'use client';
import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '../database.types';

export function supabaseBrowser() {
  return createBrowserClient<Database, 'appops'>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { db: { schema: 'appops' } },
  );
}
