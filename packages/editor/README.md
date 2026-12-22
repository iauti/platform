# @iauti/platform-editor

Rich-text editing for the text IAUTI Platform apps show (spec §10): Tiptap in the browser, Markdown in
storage. Bold, italic, links and lists only, so the Markdown still reads fine as plain text.

```tsx
import { RichTextEditor } from '@iauti/platform-editor';            // 'use client'
import { Markdown } from '@iauti/platform-editor/markdown';          // server-safe viewer + helpers
import '@iauti/platform-editor/text.css';                            // list/link/placeholder styles

<RichTextEditor value={md} onChange={setMd} placeholder="English text…" />
<RichTextEditor name="body" />                               // inside a plain <form>
<Markdown source={md} />
```

Styling uses Tailwind classes named after the `@iauti/platform-theme` tokens (`line`, `accent`, `ink`, …); import its `theme.css` and add
`@source` for this package's `src` in the app's CSS.
