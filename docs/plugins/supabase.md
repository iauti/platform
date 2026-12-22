# Supabase

Your own Supabase project as the whole backend: the manifest, feedback reports with screenshots,
reply threads and an ideas board.

## 1. Apply the SQL

[`plugins/supabase/supabase/platform.sql`](../../plugins/supabase/supabase/platform.sql) creates the
`platform` schema (manifests, reports, messages, ideas, votes), RPC functions and a private `platform`
storage bucket. Copy it into `supabase/migrations/` and `supabase db push`, or paste it into the
SQL editor.

How it is locked down:

- Every table has row level security **on** and **no** policies for `anon` / `authenticated`: the
  public key cannot read or write any table directly.
- The app only calls `SECURITY DEFINER` functions: `platform_manifest`, `platform_submit_report`,
  `platform_thread_messages`, `platform_thread_reply`, `platform_board_list`, `platform_board_vote`,
  `platform_board_propose`.
- A thread is readable only with its random 48-hex-character token, which only the reporting
  device gets back.
- The bucket accepts uploads under `reports/` only and is not public.
- Board proposals stay hidden until you set `approved = true`.

## 2. Use the plugin

```ts
import { createClient } from '@supabase/supabase-js';
import { supabase } from '@iauti/platform-supabase';

const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const ops = createPlatform({ app: 'suitcase' })
  .use(reactNativePlatform())
  .use(supabase(client))           // config + feedback + threads + screenshots + board
  .with(updates()).with(feedback()).with(board());
```

| Option | Default | |
|---|---|---|
| `config` | `true` | Read the manifest from `platform.manifests` (row `app = 'suitcase'`). Set `false` and add `staticConfig` to keep the manifest elsewhere. |
| `feedback` | `true` | Reports via `platform_submit_report`, threads via `platform_thread_*`. |
| `bucket` | `'platform'` | Screenshot bucket, or `false`. |
| `board` | `true` | Ideas board. |

## 3. Work with it

- **Publish a manifest:** insert or update a row in `platform.manifests` (Table editor).
- **Read reports:** `platform.reports`, newest first. Screenshots are in Storage under
  `reports/<report id>/`.
- **Reply:** `select platform.reply_as_team('<report id>', 'Fixed in 0.3 — thanks!');` with the
  service role (SQL editor). The user sees it the next time the app calls
  `ops.feedback.refreshThreads()`.
- **Board:** insert ideas with `approved = true`; set `status = 'shipped', shipped_in = '0.3.0'`
  when done.

The anon key can create reports, so rate limiting is up to you (Supabase's API gateway, or a check
in `platform_submit_report`).
