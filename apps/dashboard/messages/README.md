# Messages

Every text the site and the dashboard show, in English (`en/`) and German (`de/`): one JSON file
per namespace (`Landing`, `Rules`, `Billing`, …), nested keys, [ICU](https://next-intl.dev/docs/usage/messages)
syntax for arguments and plurals. `en.ts` and `de.ts` put the namespaces together; `src/i18n/request.ts`
loads the one for the page's language (from the URL: `/p/x` English, `/de/p/x` German).

## Adding or changing a text

1. Add the key to `en/<Namespace>.json`. English is the source: its types drive the code.
2. Add the same key to `de/<Namespace>.json` (formal "Sie", the wording of the landing page).
3. Use it: `useTranslations('Ns')` in client components, `await getTranslations('Ns')` on the server.

A new namespace also goes into `en.ts`, `de.ts` and `DASHBOARD_NAMESPACES` (`src/i18n/dashboard.ts`)
if dashboard client components use it.

## What is checked

- **Keys and arguments, at type-check time.** `pnpm typecheck` writes `en/*.d.json.ts` (literal types,
  not committed; `next dev` and `next build` keep them fresh too), so a missing key, a missing
  argument (`t('team.title')` without `count`) or a number passed to a text argument fails.
  Numbers shown to people are `{count, number}` or plurals, so they follow the language.
- **German is complete.** `test/messages.test.ts` fails when German misses a key or uses other
  arguments or tags than English.

## Translation services (Tolgee, or any tool that reads this layout)

The layout is what Tolgee, Crowdin, Lokalise and Phrase import and export as is: one nested JSON file
per language and namespace, ICU messages. For Tolgee, `.tolgeerc.json` maps it:

```sh
export TOLGEE_API_KEY=tgpak_…   # a project API key (Tolgee → Project → Integrate); never commit it
pnpm i18n:push                  # upload en/ and de/ (namespaces = file names)
pnpm i18n:pull                  # download every language back into messages/<language>/<Namespace>.json
```

A new language: add it in Tolgee (or copy `en/` to `messages/<code>/`), add the code to `routing.locales`
(`src/i18n/routing.ts`), create `messages/<code>.ts` like `de.ts`, and pull. Review the diff of a
pull like any code change: the tests and the type-check still guard it.
