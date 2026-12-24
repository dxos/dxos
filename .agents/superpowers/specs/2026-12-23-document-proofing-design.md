# Document proofing: background spelling and object links — design

Status: approved 2026-12-23 (Rich): findings are kept in memory only (no ECHO writes); links are suggested and applied on click. Package: `@dxos/plugin-document`. Applies to both document formats: markdown
(CodeMirror) and rich text (Wordgard, `@dxos/react-ui-document`).

## Intent

A cheap background process watches a document while it is edited and produces **findings**:

1. **Spelling** — a misspelled word and its suggested corrections.
2. **Object links** — a plain-text mention of a Person or Organization in the space that could link to that object.

It never writes to the stored text on its own; a finding changes the document only when the user accepts it. Both
finding kinds share one pipeline, so grammar or style findings from a model can be added later without new plumbing.

## Goals, non-goals, anti-goals

- Goals: both finding kinds in both formats; re-check only changed blocks; offline and free for spelling and links.
- Non-goals (v1): grammar and style; languages other than English; documents nobody has open; a personal dictionary
  that syncs between devices; creating new Person/Organization objects for unknown names.
- Anti-goals: work that stalls typing; marks in the wrong place after an edit; flagging code, URLs, existing links or
  front matter; a per-keystroke network call; a comment thread per typo.

## Approaches

### Where spelling runs

| # | Checker | Download | Latency per block | Cost | Catches |
|---|---------|----------|-------------------|------|---------|
| 1 | Hunspell dictionary (`typo-js` en_US; planned as `nspell`, see plan) in a Web Worker | ~200 KB gz, once | < 1 ms; suggestions ~10–50 ms, on demand | 0 | non-words |
| 2 | Harper (Rust → WASM) in a Web Worker | ~8.3 MB gz, once | ~1–5 ms | 0 | non-words + grammar |
| 3 | Cheap LLM on EDGE through an operation (haiku-4-5 or Workers AI) | none | 0.5–2 s | ~$0.0005 per changed paragraph | real-word errors (their/there), context |
| 4 | Local LLM (Ollama llama-3.2-1b) | 1 GB+, desktop only | 1–5 s | 0 | as 3, less reliably |
| 5 | Native browser `spellcheck` attribute | 0 | — | 0 | non-words; no API, no markdown awareness |

**Pick: 1 now; 3 later behind the same `Checker` interface.** 2 is the local-grammar upgrade, too heavy for v1. 4 is
slow and desktop-only. 5 cannot drive our UI.

### How findings reach the user

| # | Delivery | For | Against |
|---|----------|-----|---------|
| A | **Ephemeral marks** in the editor (underline + popover), kept in memory per user | instant; no ECHO writes; per-user ignore list; no clutter | gone when the document closes; collaborators do not see them |
| B | **Proposal comments**: a `Thread` + `AnchoredTo` + `proposal` message per finding (the `CommentOperation.CreateProposals` shape, agent sender) | persistent; shared; reuses the comment panel's Accept button; works headless (EDGE) | a document with 30 typos gets 30 threads, each a Thread + Feed + relation synced to every peer; must auto-resolve threads whose text was retyped; one user's "ignore" hides it for all; `AcceptProposal` has no handler today and rich-text comments do not exist yet |
| C | A for everything, plus "Comment" in the popover to promote one finding to a proposal comment | best of both | one more action |

**Pick: A for both kinds in v1, with C's "promote to comment" as the follow-up once rich-text comments land.**
Spelling is high-volume and personal, which is exactly what comments are bad at; comments fit low-volume findings
that others should see (grammar or wording proposals from the model tier). Object-link findings are low-volume and
could go either way; marks keep one UI for v1.

## Design

```
Text (ECHO) ──change──▶ ProofingController (per open article, debounced 750 ms)
                          │ readMarkdownView(document, text) → { markdown, runs }
                          │ extractBlocks(markdown) → [{ key: hash(text), from, text, skips }]
                          │ cache: Map<key, Finding[]>  → only uncached blocks are checked
                          ▼
              ┌───────────┴────────────┐
      SpellingRule                LinkRule
      DictionaryChecker           extractProperNouns → lookup(name) in space
      (nspell, Web Worker)        (Person, Organization; clear winner only)
              └───────────┬────────────┘
                          ▼
              Finding[] in markdown-view offsets + snapshot hash
                          ▼
           ┌──────────────┴───────────────┐
   CodeMirror extension              Wordgard extension
   (view offset = CM pos)            viewToStored → indexToPosition → Wordgard pos
           └──── underline + popover; accept → editor transaction ────┘
```

1. **Trigger.** The controller subscribes to the document's `Text` and debounces 750 ms after the last change. It runs
   only in the two article views (`DocumentArticle`, `RichDocumentArticle`), not in cards or previews, so a board of
   cards runs nothing.
2. **Reading.** Add `MarkdownContent.readMarkdownView(document, text): MarkdownView`: for a rich body
   `toMarkdown(readDoc(...))` (markdown plus offset runs); for a markdown body identity runs. `readMarkdown` becomes
   `readMarkdownView(...).markdown`.
3. **Changed blocks only.** Blocks come from the lezer markdown parser: paragraphs, headings, list items, table cells,
   blockquotes. Findings are cached per block-text hash (LRU per document), so an edit re-checks one block. Object
   links depend on the space too, so link findings are also invalidated when a Person/Organization is added or renamed.
4. **Skipped text.** Inline and fenced code, URLs, link labels and destinations (existing object links are never
   re-suggested), HTML, front matter, words with digits, ALL-CAPS acronyms, camelCase, personal-dictionary words.
   A proper noun that matches a space object is not also reported as a misspelling.
5. **Rules.** `interface Rule { kind; check(blocks, context): Effect<Map<BlockKey, Finding[]>> }`.
   `Finding = { kind: 'spelling' | 'link', from, to, text, suggestions?, target?: DXN }`.
   - `SpellingRule`: `DictionaryChecker` in a Web Worker; `dictionary-en` files ship as `?url` assets (the pattern
     `plugin-canvas` uses for `esbuild.wasm`), loaded on first use and lazily imported from the article only, so
     nothing enters the EDGE bundle. Suggestions are computed when the popover opens.
   - `LinkRule`: reuses `extractProperNouns` / `resolveEntities` / `makeDatabaseLookup` from
     `@dxos/pipeline-transcription` (moved to a small shared module if that dependency is too heavy for the plugin).
     Links only a clear winner; ties are left alone.
6. **Freshness.** Each result carries the hash of the markdown it was computed from. Each editor extension keeps its
   marks in its own state and maps them through every transaction, so marks stay on the right word while a check is in
   flight; a stale result is dropped and the next debounce recomputes.
7. **Positions.** Markdown: view offset = stored offset = CodeMirror position. Rich text: `viewToStored` then
   `indexToPosition` (`@dxos/react-ui-document/model`).
8. **UI.** Spelling: red wavy underline; popover with up to 5 suggestions, "Add to dictionary", "Ignore". Link: dotted
   underline; popover shows the object (icon + name) with "Link" and "Ignore". Accept dispatches an editor
   transaction: a text replacement for spelling; for a link, `[Label](echo:///<id>)` in markdown or a
   `createObjectNode(ObjectLink, { url, label })` leaf in rich text. The stored text changes only through each
   editor's normal sync path.
9. **Settings.** "Check spelling" and "Suggest links" toggles (default on). Personal dictionary in the plugin's local
   settings store (per device).

## As built (changes since the design was approved)

- **One setting.** `proofing` (default on) turns spelling and link checks on and off; there is no personal dictionary.
  Ignore lasts for the session, in every document, and "Stop ignoring" undoes it.
- **Worker URL.** The spelling worker loads from `new URL('./spell-worker.ts', import.meta.url)`, not a package
  export, so Storybook and the library build resolve it the same way.
- **Menus, not a popover.** Clicking an underline opens a react-ui `Menu` with its fixes. Right-click (or ⌘./Ctrl+.,
  Shift+F10, the menu key) opens the same menu on the selection, the word or the caret, with Stop ignoring,
  Cut/Copy/Paste and actions other plugins contribute through `MarkdownCapabilities.ContextMenuExtension`. An action is
  an Operation from `MarkdownOperation.EditorContextInput` (`text`, `selection`, `paragraph`, `offset`) to
  `EditorContextOutput` (`replace`, optional paragraph `range`); the menu applies the edit, so one action works in both
  editors. Shift+right-click keeps the browser's menu.
- **Grammar.** A third finding kind with an amber underline. The `grammar` setting picks the engine: `off` (default)
  or `model`, which sends changed paragraphs to `MarkdownOperation.CheckGrammar` (Haiku 4.5). The model reports the
  wrong text, not offsets; `locateIssues` places it. The grammar rule is *deferred*: the controller does not await it,
  so spelling and links appear at once, and grammar findings arrive on the check its completion triggers.
  `GrammarChecker` is the slot for Harper: a WASM engine in the spelling worker whose lints map to `GrammarIssue`.

## Where code goes (builder's call, stated)

- `plugin-document/src/proofing/`: controller, block extraction, cache, rules, `DictionaryChecker` + worker.
- `plugin-document/src/extensions/proofing/`: CodeMirror and Wordgard renderers and the shared popover.
- `MarkdownContent.readMarkdownView` in `plugin-document/src/types/MarkdownContent.ts`.
- New catalog dep: `typo-js` (ships typings and exports its dictionaries).

## Tests and done

- Unit: block extraction and skip rules; only the changed block is re-checked; `DictionaryChecker` flags known
  misspellings with suggestions; `LinkRule` links a clear winner and skips ties and existing links; rich-text position
  mapping; CodeMirror marks map through edits.
- Stories: a markdown and a rich text document, seeded with misspellings and mentions of a seeded Person and
  Organization, showing both underline kinds and the popover.
- Typecheck, lint, `pnpm format`; PR via `submit-pr` / `pr-description`.

## Next (not v1)

- "Comment" action: promote a finding to a proposal comment (needs rich-text comments and an `AcceptProposal`
  handler).
- Harper as a local grammar engine (`grammar: 'harper'`); dictionaries per document language.
