# @appops/editor

Rich-text editing for the text AppOps apps show (spec §10): Tiptap in the browser, Markdown in
storage. Bold, italic, links and lists only, so the Markdown still reads fine as plain text.

```tsx
import { RichTextEditor } from '@appops/editor';            // 'use client'
import { Markdown } from '@appops/editor/markdown';          // server-safe viewer + helpers
import '@appops/editor/text.css';                            // list/link/placeholder styles

<RichTextEditor value={md} onChange={setMd} placeholder="English text…" />
<RichTextEditor name="body" />                               // inside a plain <form>
<Markdown source={md} />
```

Styling uses Tailwind classes and the dashboard's `line` / `accent` colour tokens; add
`@source` for this package's `src` in the app's CSS.
