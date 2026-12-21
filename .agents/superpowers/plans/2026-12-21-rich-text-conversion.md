# Rich Text ↔ Markdown Conversion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A DOM-free `@dxos/react-ui-document/model` entry point that converts markdown to a Wordgard document and back,
with a map from markdown-view offsets to stored indexes.

**Architecture:** The pure parts of `react-ui-document` (spans, positions, diff, `updateDoc`, the object leaf types,
table conversion) move under `src/model/`, which imports neither React nor the editor's view code. `fromMarkdown`
parses with remark (mdast) and builds Wordgard nodes; `toMarkdown` is a hand-written serializer that records, for each
text run, where it lands in the output. Nothing in a plugin uses this yet; the Format step of the design does.

**Tech Stack:** Wordgard 0.7.0 (`wordgard/doc`, `wordgard/schema`, `wordgard/state`, `wordgard/table`), Automerge,
`unified` + `remark-parse` + `remark-gfm` + `remark-frontmatter` (catalog), vitest (node project).

**Spec:** `.agents/superpowers/specs/2026-12-21-document-two-formats-design.md` (§Conversion, §Comments row
"`CommentOperation.Create` with `range`", §Tests, Order of work step 2).

## Global Constraints

- `src/model/**` imports no `react`, `react-dom`, `@dxos/react-*` or `wordgard/editor` directly, and every model test
  runs in the vitest **node** project (no happy-dom). Operations run in Node and workerd.
- Going through HTML is not an option: Wordgard's HTML parser needs a browser.
- Object links map to `[label](echo:…)` and embeds to `![label](echo:…)`, as markdown documents store them; the object
  schemes are `echo:`, `eid:`, `dxn:`.
- `toMarkdown` drops colour, background, underline, super- and subscript, alignment, text direction and image size. It
  is a view of the document, never its stored form.
- No new serializer dependency: `mdast-util-to-markdown` is not in the catalog and cannot report offsets.
- Deps are added with `pnpm add --filter "@dxos/react-ui-document" --save-catalog "<package>"`.
- The package stays `"private": true` in this plan.

## Review Focus

1. YAML frontmatter (`---\ntitle: x\n---`): without `remark-frontmatter` it parses as a rule and a setext heading and
   corrupts the document. Expected: it round-trips byte for byte. Test in Task 3.
2. GFM task items (`- [ ] buy milk`, `- [x] done`): Wordgard has no checkbox node. Expected: the marker stays as the
   item's leading text, unescaped, and round-trips. Test in Task 3.
3. Markdown-significant characters in plain text (`*`, `_`, `` ` ``, `[`, `#` at line start, `1.` at line start):
   expected to be escaped on output and to parse back to the same text. Test in Task 3.
4. Raw HTML and constructs Wordgard cannot hold (`<details>`, footnotes): expected to survive as literal paragraph text,
   not to vanish. Test in Task 3.
5. The offset map across escapes, marks and links: a view range over `**bold** and [link](x)` must map to the stored
   indexes of exactly those words. Test in Task 4.

---

### Task 1: The `model` entry point

**Files:**

- Move: `src/extensions/automerge/{spans,positions,diff}.ts` → `src/model/` (`git mv`; update importers)
- Create: `src/model/update.ts` (`applySpans` and `updateDoc` out of `src/extensions/automerge/sync.ts`)
- Create: `src/model/objects.ts` (`ObjectLink`, `ObjectEmbed`, `isObjectUrl`, the scheme list, out of
  `src/extensions/objects.ts`)
- Create: `src/model/table.ts` (`toMarkdownTable`, `fromMarkdownTable`, `tableCells`, `fitsGrid`, `hasSpans`, the grid
  limits, out of `src/extensions/table.ts`)
- Create: `src/model/schema.ts`, `src/model/index.ts`
- Move: the `spans`, `diff`, `positions` and `merge` suites of `src/extensions/automerge/automerge.test.ts` →
  `src/model/model.test.ts`
- Modify: `package.json` (`"./model"` export: source/types/import, as `./translations`), `vite.config.ts` (entry
  `model: 'src/model/index.ts'`), `src/index.ts` (re-export what it exported before, from the new paths)

**Interfaces:**

- Produces:
  - `documentSchema(): Schema` — the schema of the editor's `full` preset with tables and object leaves, built once
    with `GardState.create({ config: [...] }).schema` from `wordgard/schema`'s `fullSchema()`, `wordgard/table`'s
    table elements and the two object leaf types.
  - `updateDoc(accessor: Doc.Accessor, doc: Plot.Doc): void` (moved, same signature).
  - `docToSpans`, `spansToDoc`, `getMarkExpansion`, `positionToIndex`, `indexToPosition`, `diffDocs`, `ObjectLink`,
    `ObjectEmbed`, `isObjectUrl`, `toMarkdownTable`, `fromMarkdownTable` (moved, same signatures).

- [ ] **Step 1: Write the failing schema test** in `src/model/model.test.ts`:

  ```ts
  test('the model schema matches the editor', ({ expect }) => {
    const names = documentSchema().nodes.map((type) => type.name);
    expect(names).toEqual(expect.arrayContaining([
      'Paragraph', 'Heading', 'CodeBlock', 'Blockquote', 'HorizontalRule', 'BulletList', 'OrderedList',
      'ListItem', 'Image', 'LineBreak', 'ObjectLink', 'ObjectEmbed', 'Table',
    ]));
  });
  ```

  Add: `documentSchema()` has the same node and mark names as the state the editor builds from
  `createBasicExtensions({ tables: true })` plus `objects()` (that comparison lives in
  `src/extensions/automerge/automerge.test.ts`, which may import the editor).

- [ ] **Step 2: Run it to see it fail**

  Run: `pnpm --filter @dxos/react-ui-document exec vitest run --project=node src/model`
  Expected: FAIL, `documentSchema` not found.

- [ ] **Step 3: Move the files and write `schema.ts`.** `sync.ts`, `awareness.ts`, `objects.ts` and `table.ts` import
      from `../model/index.ts`; no shim stays at the old paths.

- [ ] **Step 4: Run the package's tests** (`moon run react-ui-document:test`) and typecheck
      (`npx tsc --noEmit -p tsconfig.json`). Expected: all PASS, including the moved spans and merge suites.

- [ ] **Step 5: Check the import rule**

  Run: `git grep -nE "from '(react|react-dom|@dxos/react-|wordgard/editor)" -- packages/ui/react-ui-document/src/model`
  Expected: no output.

- [ ] **Step 6: Commit** — `react-ui-document: a DOM-free model entry point`.

### Task 2: `fromMarkdown`

**Files:**

- Create: `src/model/markdown/parse.ts`
- Modify: `src/model/index.ts`, `package.json` (add `unified`, `remark-parse`, `remark-gfm`, `remark-frontmatter`,
  `@types/mdast` from the catalog)
- Test: `src/model/markdown/parse.test.ts`

**Interfaces:**

- Consumes: `documentSchema()`, `ObjectLink`, `ObjectEmbed`, `isObjectUrl`, `fromMarkdownTable` (Task 1).
- Produces: `fromMarkdown(markdown: string, schema?: Schema): Plot.Doc` (default `documentSchema()`).

Mapping (mdast → Wordgard):

| mdast | Wordgard |
| --- | --- |
| `paragraph` | `Paragraph` |
| `heading` (depth 1–6) | `Heading` at that level |
| `code` (lang) | `CodeBlock` with that language |
| `yaml` (frontmatter) | `CodeBlock` with language `frontmatter` |
| `blockquote` | `Blockquote` |
| `thematicBreak` | `HorizontalRule` |
| `list` ordered / unordered, `listItem` | `OrderedList` (start) / `BulletList`, `ListItem`; a task item's `[ ] ` / `[x] ` becomes the item's leading text |
| `table` | via `fromMarkdownTable` |
| `strong`, `emphasis`, `inlineCode`, `delete` | `Strong`, `Emphasis`, `Code`, `Strikethrough` |
| `link` | `Link` (href), or `ObjectLink` with the label when `isObjectUrl(url)` |
| `image` | `Image` (src, alt), or `ObjectEmbed` when `isObjectUrl(url)` |
| `break` | `LineBreak` |
| `html`, anything else | its source text (`markdown.slice(start, end)`) as literal text |

- [ ] **Step 1: Write the failing tests**, one per row, asserting the node type and its text, e.g.
      `fromMarkdown('## Title').content[0]` is a `Heading` of level 2 with text `Title`, and
      `fromMarkdown('[Ada](echo:/abc)')` holds one `ObjectLink` leaf whose value is `echo:/abc`.
- [ ] **Step 2: Run them to see them fail**: `pnpm --filter @dxos/react-ui-document exec vitest run --project=node src/model/markdown`.
- [ ] **Step 3: Implement `fromMarkdown`** as a recursive walk over the mdast root; marks accumulate down the inline
      tree and are applied to each `Leaf.text`.
- [ ] **Step 4: Run the tests to see them pass** (same command).
- [ ] **Step 5: Commit** — `react-ui-document: parse markdown into a rich document`.

### Task 3: `toMarkdown` and the round trip

**Files:**

- Create: `src/model/markdown/serialize.ts`
- Modify: `src/model/index.ts`
- Test: `src/model/markdown/round-trip.test.ts`

**Interfaces:**

- Consumes: `fromMarkdown` (Task 2), `toMarkdownTable` (Task 1).
- Produces:
  - `type OffsetRun = { view: number; stored: number; length: number }` — `view` is an offset into `markdown`,
    `stored` an index into the Automerge string (`positionToIndex` space); within a run both advance together.
  - `type MarkdownView = { markdown: string; runs: OffsetRun[] }`.
  - `toMarkdown(doc: Plot.Doc): MarkdownView`.

Output rules the tests pin: `-` for bullets, `1.` numbering from the list's start, `**`/`_`/`` ` ``/`~~`, ATX
headings, fenced code with the language, one blank line between blocks, a trailing newline; frontmatter written back
as `---\n…\n---`; tables through `toMarkdownTable`; dropped marks per Global Constraints.

- [ ] **Step 1: Write the failing round-trip test**: a `test.each` over a fixture list in which
      `toMarkdown(fromMarkdown(source)).markdown === source` — one fixture per mapping row of Task 2, nested lists
      (bullet in ordered), a table with alignment, and the Review Focus items 1–4:

  ```ts
  const fixtures = [
    '---\ntitle: x\n---\n\n# Notes\n',
    '- [ ] buy milk\n- [x] done\n',
    'Not \\*bold\\* and \\# not a heading\n',
    '<details>open</details>\n',
    // …one per construct
  ];
  ```

  Add: a rich document with a coloured, centred paragraph serializes to the paragraph's plain markdown.
- [ ] **Step 2: Run it to see it fail**: `pnpm --filter @dxos/react-ui-document exec vitest run --project=node src/model/markdown`.
- [ ] **Step 3: Implement `toMarkdown`**, emitting text through one `write(text, storedIndex?)` helper that appends to
      the output and, for document text, extends or starts an `OffsetRun`. Escaping splits a run.
- [ ] **Step 4: Run the tests to see them pass** (same command).
- [ ] **Step 5: Commit** — `react-ui-document: serialize a rich document to markdown`.

### Task 4: View-to-stored mapping

**Files:**

- Create: `src/model/markdown/offsets.ts`
- Test: `src/model/markdown/offsets.test.ts`

**Interfaces:**

- Consumes: `MarkdownView`, `OffsetRun` (Task 3), `docToSpans` (Task 1).
- Produces: `viewToStored(view: MarkdownView, range: { from: number; to: number }): { from: number; to: number }`. An
  endpoint inside markdown syntax moves to the nearest text: `from` forward, `to` backward.

- [ ] **Step 1: Write the failing tests.** For each case, build the stored string by joining `docToSpans(doc)` text
      (block markers count as one character) and assert the mapped range slices out the quoted words:
  - `'**bold** and [link](echo:/x)'`: the view range of `bold` maps to stored `bold`; of `link` to stored `link`.
  - A range starting on the first `*` of `**bold**` maps to start at `b`.
  - A range across two paragraphs maps across the block marker.
  - Text after an escape (`\*` then `word`) maps to `word`.
- [ ] **Step 2: Run them to see them fail**: `pnpm --filter @dxos/react-ui-document exec vitest run --project=node src/model/markdown/offsets.test.ts`.
- [ ] **Step 3: Implement `viewToStored`** by binary search over `runs` (sorted by `view`).
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Full check**: `moon run react-ui-document:test`, `npx tsc --noEmit -p tsconfig.json`,
      `moon run react-ui-document:lint`, `pnpm format`. Expected: clean.
- [ ] **Step 6: Commit and open the PR** (submit-pr, pr-description). No changeset: the package is private.
