# @iauti/platform-ui

The dashboard's building blocks, usable by any IAUTI Platform React app: `Button`, `Field`/`Input`/`Select`/`Textarea`, `Card`, `Notice`, `Pill`, `Segmented`, `Table`, `CodeBlock`, `CopyButton`, `SdkSnippets`, `Picker`, `FileTextarea`, `DropZone`, `StackedArea` and `JsonEditor` (CodeMirror 6, loaded on the client only).

- Colours, sizes and fonts come from `@iauti/platform-theme`. Tailwind must scan this package: `@source '<path>/packages/ui/src';` in the app's CSS.
- No router and no i18n library. Link components (`ButtonLink`, tab links) stay in the app. The words components say are English by default; pass translations once with `<UiTextProvider value={…}>`.
- `@iauti/platform-ui/highlight` colours code with Shiki on the server (`highlight`, `highlightSnippets`); pass the result as `tokens` to `CodeBlock`.
- TypeScript source, no build step: add the package to Next's `transpilePackages`.
