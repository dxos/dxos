# Document proofing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Underline misspellings and linkable Person/Organization mentions in markdown and rich text documents, with
fixes applied only when the user accepts them.

**Architecture:** A pure, editor-agnostic core (`src/proofing/`) turns markdown into blocks, runs rules per changed
block and returns findings in markdown offsets. Two thin editor extensions (CodeMirror, Wordgard) feed the core from
their own document on a debounce, map findings to editor positions, draw underlines and report the finding under the
caret; one React popover offers the fixes.

**Tech Stack:** TypeScript, Effect, CodeMirror 6, Wordgard, `typo-js` (Hunspell en_US) in a Web Worker, vitest,
Storybook.

**Spec:** `.agents/superpowers/specs/2026-12-23-document-proofing-design.md`

## Global Constraints

- Findings are kept in memory only; nothing is written to ECHO or the text until the user accepts a fix.
- Runs only in `DocumentArticle` and `RichDocumentArticle`, never in cards or previews.
- Debounce 750 ms after the last edit; only blocks whose text changed are re-checked.
- Links are suggested only for a clear winner (exactly one object has that name); ties are skipped.
- Nothing from the checker may enter the EDGE bundle (`edge-bundle.test.ts` must stay green).

## Decisions made while planning (builder's calls)

- `typo-js` replaces `nspell`: it exports its dictionaries as package subpaths (so `?url` works) and loads in ~40 ms;
  `check` is ~0.1 µs a word; `suggest` is 15–425 ms a word, so the checker runs in a Web Worker, shipped like
  `@dxos/react-ui-canvas/generator-worker` (package export + vite entry + self-referencing `new Worker(new URL(...))`).
- Each editor extension reads its own document (CodeMirror text; Wordgard `toMarkdown(state.doc)`, the same function
  `MarkdownContent.readMarkdown` uses), so the snapshot and the positions it maps to are always the same version. No
  `readMarkdownView` is needed.
- The link rule matches names from the space's Person (`fullName`, `preferredName`, `nickname`) and Organization
  (`name`) objects in memory instead of a full-text query per noun, which avoids a dependency on
  `@dxos/pipeline-transcription` and its AI stack.
- Blocks are split by a small markdown scanner (blank lines, fenced code, front matter), with inline masking for code
  spans, links, autolinks, URLs and HTML.

## Review Focus

1. A word being typed (`recie|`) must not flash an underline on each keystroke: the debounce holds results until idle.
2. An edit while a check is in flight: the stale result is dropped (version check), marks still map through edits.
3. A name inside an existing link (`[Alice](echo:///…)`) or rich `ObjectLink` must not be re-suggested.
4. Words in fenced/inline code, URLs, emails and front matter must not be flagged.
5. A misspelled-looking proper noun that matches a space object (e.g. "Burdon") is a link finding, not a spelling one.

---

### Task 1: Core — blocks, findings, controller

**Files:**
- Create: `packages/plugins/plugin-document/src/proofing/types.ts`, `blocks.ts`, `controller.ts`, `index.ts`
- Test: `packages/plugins/plugin-document/src/proofing/blocks.test.ts`, `controller.test.ts`

**Interfaces (produces):**
- `type Finding = { kind: 'spelling' | 'link'; from: number; to: number; text: string; target?: { uri: string; label: string; icon?: string } }`
- `type Block = { key: string; from: number; text: string }` — `text` is the block with masked spans replaced by spaces (same length).
- `extractBlocks(markdown: string): Block[]`
- `type Word = { from: number; to: number; text: string }`; `extractWords(block: Block): Word[]` (absolute offsets).
- `interface Rule { id: string; check(blocks: readonly Block[]): Effect.Effect<Map<string, Finding[]>> }` — findings relative to the block start.
- `class ProofingController { constructor(rules: Rule[]); check(markdown: string): Effect.Effect<Finding[]>; invalidate(ruleId?: string): void }` — absolute offsets, sorted; caches per (rule, block key); LRU of 2,000 blocks.

- [ ] Tests: fenced code, inline code, URL, link destination and label, HTML tag and front matter are masked; offsets
  of a word after masked text are exact; `controller.check` calls a counting rule only for the changed block on the
  second run; `invalidate('link')` re-runs only that rule.
- [ ] Implement; run `pnpm --filter @dxos/plugin-document exec vitest run --project=node src/proofing`.
- [ ] Commit.

### Task 2: Spelling rule + worker

**Files:**
- Create: `src/proofing/spelling.ts` (`SpellChecker` interface, `TypoSpellChecker`, `spellingRule(checker)`),
  `src/proofing/spell-worker.ts` (worker entry), `src/proofing/worker-checker.ts` (`WorkerSpellChecker`, browser).
- Modify: `package.json` (dep `typo-js` via catalog; export `./spell-worker`), `vite.config.ts` (entry
  `spell-worker`), `pnpm-workspace.yaml` catalog.
- Test: `src/proofing/spelling.test.ts` (node, loads the dictionary files from `typo-js` with `fs`).

**Interfaces:**
- `interface SpellChecker { check(words: readonly string[]): Effect.Effect<boolean[]>; suggest(word: string, limit?: number): Effect.Effect<string[]> }`
- `spellingRule(checker: SpellChecker, options?: { ignore?: (word: string) => boolean }): Rule` (id `'spelling'`)
- Skips words with digits, ALL-CAPS ≤ 6 letters, camelCase, single letters; strips possessive `'s` before checking.

- [ ] Tests: "recieve" and "teh" flagged with exact offsets; "receive", "API", "iPhone", "x2", "Alice's" not flagged;
  `suggest('recieve')` contains "receive"; `ignore` suppresses a word.
- [ ] Implement; worker protocol `{ id, type: 'init', aff, dic } | { id, type: 'check', words } | { id, type: 'suggest', word, limit }`.
- [ ] Run tests; commit.

### Task 3: Link rule

**Files:** Create `src/proofing/links.ts`; Test `src/proofing/links.test.ts`.

**Interfaces:**
- `type LinkTarget = { uri: string; label: string; icon?: string }`
- `type NameIndex = Map<string, LinkTarget[]>`; `createNameIndex(objects: readonly Obj.Unknown[]): NameIndex`
- `linkRule(getIndex: () => NameIndex): Rule` (id `'link'`) — whole-word, case-sensitive, longest name first,
  non-overlapping; skips names mapping to more than one target.

- [ ] Tests: "Alice Smith" in text → one finding with Alice's URI; "Alice" alone when another Person is also
  "Alice" → none; masked link label → none; "Acme Corp" matched as the longer name over "Acme".
- [ ] Spelling suppression: `ProofingController` drops a spelling finding that overlaps a link finding (test in
  `controller.test.ts`).
- [ ] Run tests; commit.

### Task 4: CodeMirror extension

**Files:** Create `src/extensions/proofing/codemirror.ts`; Test `src/extensions/proofing/codemirror.test.ts`.

**Interfaces:**
- `type ProofingHandle = { controller: ProofingController; onActive: (active: ActiveFinding | undefined) => void; delay?: number }`
- `type ActiveFinding = { finding: Finding; anchor: DOMRect | null; apply: (replacement: { text: string } | { link: LinkTarget }) => void; ignore: () => void }`
- `proofing(handle: ProofingHandle): Extension` — `StateField<DecorationSet>` + `setFindings` effect (with the doc
  version it was computed for); marks map through changes; a `ViewPlugin` debounces and runs the controller;
  `cm-proofing-spelling` / `cm-proofing-link` classes (wavy red / dotted).
- Link accept inserts `[label](uri)` over the range.

- [ ] Tests (node, `EditorState` only): applying `setFindings` decorates the ranges; an insertion before a mark
  shifts it; a stale version is ignored.
- [ ] Implement; run tests; commit.

### Task 5: Wordgard extension

**Files:** Create `src/extensions/proofing/wordgard.ts`; Test `src/extensions/proofing/wordgard.test.ts`.

**Interfaces:**
- `proofingDocument(handle: ProofingHandle): GardState.Extension` — `GardState.Field` + `Transaction.Effect`,
  `Decoration.Range.wrapper('span', { attributes: { class } })`, `Wordgard.Plugin` scheduler (pattern of
  `react-ui-document/src/extensions/hint.ts`).
- `toEditorRanges(doc: Plot.Doc, view: MarkdownView, findings: Finding[]): Finding[]` — `viewToStored` then
  `indexToPosition`; drops findings that collapse to empty.
- Link accept replaces the range with `createObjectNode(ObjectLink, { url, label })`.

- [ ] Tests: `toEditorRanges` on a doc with a heading and bold text maps "recieve" to the editor range whose text is
  "recieve".
- [ ] Implement; run tests; commit.

### Task 6: Popover, hook, wiring, settings, stories

**Files:**
- Create: `src/components/ProofingPopover/ProofingPopover.tsx` (+ `index.ts`), `src/hooks/useProofing.ts`.
- Modify: `src/containers/DocumentArticle/DocumentArticle.tsx`,
  `src/containers/RichDocumentArticle/RichDocumentArticle.tsx`, `src/types/Settings.ts` (`spelling`, `linkSuggestions`
  booleans, default on), `src/translations.ts`.
- Create stories: `src/containers/DocumentArticle/Proofing.stories.tsx` and
  `src/containers/RichDocumentArticle/RichDocumentArticle.stories.tsx` (seeded misspellings + Person/Organization).

**Interfaces:**
- `useProofing({ db, enabled }): { handle: ProofingHandle; popover: ProofingPopoverProps }` — one controller per
  article; queries Person/Organization and calls `controller.invalidate('link')` when they change.
- `ProofingPopover({ active, suggest })` — spelling: up to 5 suggestions + "Ignore"; link: object label + "Link" +
  "Ignore"; anchored with `getAnchorRect`.

- [ ] Wire both articles; check both stories in storybook (screenshots).
- [ ] Full checks: `moon run plugin-document:build`, `moon run plugin-document:lint -- --fix`, tests, `pnpm format`.
- [ ] Commit; open the PR (`submit-pr`, `pr-description`).
