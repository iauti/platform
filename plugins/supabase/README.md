# @iauti/platform-supabase

Your own Supabase project as the whole IAUTI Platform backend: the manifest, feedback reports with
screenshots, reply threads and an ideas board. The SQL ships in this package
(`supabase/platform.sql`): row level security on every table, the app only calls
`SECURITY DEFINER` functions.

## Install

```bash
npm install @iauti/platform-supabase @supabase/supabase-js
```

`@iauti/platform` is a peer dependency (`@iauti/platform-react-native` brings it).

## Quick start

1. Apply the SQL: copy `node_modules/@iauti/platform-supabase/supabase/platform.sql` into
   `supabase/migrations/` and `supabase db push`, or paste it into the SQL editor.
2. Use the plugin:

```ts
import { createClient } from '@supabase/supabase-js';
import { createPlatform, reactNativePlatform, updates, feedback, board } from '@iauti/platform-react-native';
import { supabase } from '@iauti/platform-supabase';

const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

export const ops = createPlatform({ app: 'my-app' })
  .use(reactNativePlatform())
  .use(supabase(client)) // config + feedback + threads + screenshots + board
  .with(updates()).with(feedback()).with(board());
```

Docs: [Supabase plugin](https://github.com/iauti/platform/blob/main/docs/plugins/supabase.md) · [Repository](https://github.com/iauti/platform)

MIT licensed.
