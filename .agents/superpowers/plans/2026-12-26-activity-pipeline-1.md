# Activity pipeline, first pull request: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Read documents and outlines for names and facts as people write, and show them in one Insights companion.

**Architecture:** `analyze()` is split: the chat reader keeps the feed, and a shared `read()` takes items from any source.
`analyzeText()` is the second reader, for markdown. plugin-brain runs it in the app after a pause in typing and when an
article opens, if the article's settings object says so.

**Tech stack:** Effect, ECHO, `@dxos/pipeline-conversation`, `@dxos/pipeline-rdf`, CodeMirror, Storybook.

**Spec:** [activity pipeline design](../specs/2026-12-26-activity-pipeline-design.md)

## Global constraints

- Nobody's text is sent to a model before someone turns Facts on for that article.
- A run after typing starts after 5 s without a keystroke, and at most every 30 s. It reads only paragraphs edited here.
- A paragraph's source is `<object URI>#<hash of its text>`; its facts' `conversation` is the object URI.
- A run forgets a paragraph only when this device saw the edit that removed it, and before it calls the model.
- An item is given up on after 3 failures; an unavailable service does not count.
- Requests for chats and email stay byte-identical, so recorded model fixtures still match.
- No casts to silence types. Effect over Promises. `workspace:*` dependencies. `pnpm format` before each commit.

## Review focus

1. A device with an older copy of the text opens the document: nothing is forgotten (Task 2).
2. The same paragraph is typed back after it was deleted: its facts return (Task 2).
3. Facts is turned off during the pause after typing: nothing is sent (Task 4).
4. A 200-paragraph document is turned on: it is read in batches, and stopping keeps what was read (Task 2).
5. A deleted document: Kai's lookup no longer returns its facts (Task 3).

### Task 1: Split `analyze()` into a reader and `read()`

**Files:** create `pipeline-conversation/src/read.ts`; modify `src/analyze.ts`, `src/index.ts`. Existing tests are the check.

**Produces:**

```ts
export type Item = {
  readonly source: Fact.SourceUri;
  readonly conversation: string;
  readonly text: string;
  readonly hash: string;
  readonly date?: string;
  readonly speaker: Pick<ExtractDocument, 'author' | 'agent'>;
};
export type ReadOptions = {
  readonly rules: readonly string[];
  readonly names?: boolean;
  readonly batchSize?: number;
  readonly extract?: AnalyzeOptions['extract'];
  /** What the model is shown before a batch; by default the 8 items before it. */
  readonly contextOf?: (batch: readonly Item[]) => string | undefined;
  readonly onProgress?: (progress: AnalyzeProgress) => void;
};
/** Reads `unread`, in runs of consecutive `items`. */
export const read: (items: readonly Item[], unread: ReadonlySet<Item>, options: ReadOptions) =>
  Effect.Effect<{ read: number; facts: number; settled: ReadonlySet<Item> }, SemanticIndexError, Services>;
```

- [ ] Move batching, storing, failure counting and extraction to `read()`; `analyze()` keeps the feed walk, `since`,
  look-back, deletions and `formerSource`.
- [ ] Run `pnpm --filter @dxos/pipeline-conversation exec vitest run --project=node`. Expected: all pass with no test edited.
- [ ] Commit `pipeline-conversation: read items from any source`.

### Task 2: Read markdown text

**Files:** create `pipeline-conversation/src/{text-items.ts,analyze-text.ts}` with tests; modify
`pipeline-rdf/src/{types/index.ts,internal/stages/extract.ts,stages/extract-facts.ts}` with tests.

**Produces:**

```ts
/** Paragraphs, lists and tables with the headings above each; code and URLs left out; equal blocks once. */
export const documentBlocks: (markdown: string) => readonly { text: string; headings: readonly string[] }[];
/** Items with the items above each in the tree; checkboxes left out. */
export const outlineBlocks: (markdown: string) => readonly { text: string; headings: readonly string[] }[];
export const analyzeText: (options: {
  subject: Obj.Unknown;
  title?: string;
  blocks: readonly TextBlock[];
  /** Limits the run to these block texts; without it every unread block is read. */
  edited?: ReadonlySet<string>;
  /** Block texts this device saw removed. */
  removed?: readonly string[];
  onProgress?: AnalyzeOptions['onProgress'];
}) => Effect.Effect<AnalyzeResult, SemanticIndexError, Services>;
```

- [ ] `ExtractOptions.names`: the payload and prompt gain `names: { label, kind, quote }[]`, and each becomes a fact with
  predicate `mentions`, whose subject is the conversation's URI. Tests: without it the request is unchanged; a name whose
  quote is not in the text is dropped.
- [ ] A lenient reply with no parseable payload fails with `SemanticIndexError`. Test: a chat message answered with prose is
  retried, and given up on after three runs.
- [ ] Block tests: a heading is context and not a block; moving a block or renaming its heading keeps its source; ticking an
  item keeps its source; two equal paragraphs give one; a fenced code block gives none.
- [ ] `analyzeText` tests: a second run makes no model call; an edit replaces the old facts; `removed` forgets before a
  failing model call; a block missing from the text but not in `removed` keeps its facts; a removed block typed back is
  read again; two stored readings of one block become the newer one; a statement about "we" is left out by a rule.
- [ ] Commit `pipeline-conversation: read documents and outlines for facts`.

### Task 3: Forget deleted articles

**Files:** modify `pipeline-conversation/src/analyze.ts` (`forgetDeleted`) and its test.

- [ ] `forgetDeleted()` also forgets facts whose `conversation` is a deleted object of the space. Test: a document with facts
  is deleted, and a lookup returns none; a document that is only missing from this device keeps them.
- [ ] Commit `pipeline-conversation: forget the facts of deleted articles`.

### Task 4: Settings, operation and the typing hook

**Files:** create in `plugin-brain/src`: `types/ArticleInsights.ts`, `article-text.ts`,
`operations/{analyze-article,set-article-analysis}.ts`, `capabilities/activity.ts`; modify `types/BrainOperation.ts`,
`dx.config.ts`, `package.json` (add `@dxos/plugin-document`), `ConversationRun.ts`, `PLUGIN.mdl`.

**Produces:**

```ts
/** `org.dxos.type.articleInsights`, a child of the article, keyed by the article's id; the oldest wins. */
type ArticleInsights = { facts: { enabled: boolean } };
/** The text of a `Markdown.Document` (through `readMarkdown`) or an `Outline`; undefined for anything else. */
export const loadBlocks: (subject: Obj.Unknown) => Effect.Effect<Article | undefined, ..., Database.Service>;
BrainOperation.SetArticleAnalysis; // { subject, enabled }
BrainOperation.AnalyzeArticle;     // { subject, edited?, removed? } => AnalyzeResult
```

- [ ] `AnalyzeArticle` returns `{ read: 0, facts: 0, forgotten: 0 }` when Facts is off, checked when it runs. Otherwise it
  records the run as `AnalyzeConversation` does. Runs for one article never overlap.
- [ ] `activity.ts` contributes a `MarkdownCapabilities.ExtensionProvider`. It compares blocks before and after changes
  with a user event, so text that arrives by sync does not count, and calls `AnalyzeArticle` by the timing above.
  Closing the editor runs what is pending.
- [ ] Tests with a scripted model and `TestClock`: typing for 60 s gives at most two runs; a synced change gives none; off
  gives none; turned off during the pause gives none.
- [ ] A rich text document has another editor: it is read on opening only. Say so in `PLUGIN.mdl`.
- [ ] Commit `plugin-brain: read documents and outlines while people write`.

### Task 5: The Insights companion

**Files:** create `plugin-brain/src/containers/InsightsCompanion/`; modify `app-graph-builder.ts`, `react-surface.ts`,
`constants.ts`, `translations.ts`; remove the article variants of `FactsCompanion` and `PipelineCompanion`.

- [ ] One `Insights` companion on conversations, documents, outlines and every type with a `CommentConfig`, with the tabs
  **Insights** and **Pipeline**. The space-wide Pipeline and Memory panels stay.
- [ ] Insights lists Names (contacts found in the text with `makeEntityFinder`, then `mentions`, grouped by kind and label),
  then Facts without `mentions`. Selecting a name filters the facts.
- [ ] **This article / Space** switch; Space opens first until the article has facts of its own.
- [ ] Facts of a paragraph that is not in the present text are hidden. Selecting a fact scrolls to its quote.
- [ ] The footer has the Facts switch with its notice and, for an article, how many paragraphs it will read. Opening an
  article with Facts on calls `AnalyzeArticle` once.
- [ ] Commit `plugin-brain: show names and facts in one Insights companion`.

### Task 6: Stories, spec and checks

**Files:** create `stories-brain/src/stories/Insights.stories.tsx`; modify `ConversationFacts.stories.tsx` where a companion
id changed; `.changeset/activity-pipeline.md`.

- [ ] Stories **Document**, **Outline** and **Chat**, on a scripted model, each with a play test: nothing is read before the
  switch; turning it on shows names and facts; typing a sentence adds its fact; deleting the sentence removes it. **Document
  Live** uses a real model and has no test.
- [ ] Look at each story in light and dark.
- [ ] Run the tests of `pipeline-rdf`, `pipeline-conversation`, `plugin-brain`, `stories-brain` and `plugin-inbox`, then lint,
  `pnpm deus changelog check` and `pnpm format`.
- [ ] One fresh reviewer reads the whole diff; fix what they find.
- [ ] Commit. Do not push or open a pull request until Rich asks.
