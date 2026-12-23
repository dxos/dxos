# One document plugin, two formats

Status: approved by Rich on 2026-12-21, with two changes: rich text is not experimental, and comments are designed
below. Built: the rename (step 1), conversion (step 2), the suggestion lists (step 4) and the format (step 5), shipped
2026-12-23 without comments by Rich's decision; comments (step 3) on 2026-12-23, except the end-of-text writer, which
follows one release after its decoder (see Comments, As built).

## Intent

`plugin-markdown` edits markdown in CodeMirror (`react-ui-editor`). `react-ui-document` wraps Wordgard, a rich text
editor. The two store different things, so one cannot replace the other: Wordgard writes Automerge block markers and
marks, not markdown.

`plugin-markdown` becomes `plugin-document`. A `Document` says which format its body is in, and the plugin opens the
matching editor.

## Goals

1. One "Document" type for the user, in either format.
2. Existing documents open, sync and export exactly as they do now, with no migration.
3. Agents read and edit both formats through the same markdown operations.
4. No user loses settings or has the plugin turned off by the rename.

## Non-goals

- Replacing CodeMirror. Markdown documents, outlines, slides, specs and code keep it.
- Changing a document's format in place. Comments, branches and checkpoints are anchored to the stored text.
- Suggestions (tracked changes), branches, checkpoints or plugin-contributed editor extensions other than comments in
  rich documents, in the first release.

## Anti-goals

- Opening an existing markdown document in Wordgard. The first edit rewrites the whole body: every line becomes a
  paragraph of literal markdown and its newlines become block markers.
- Losing formatting that markdown cannot express when an agent edits an unrelated paragraph.

## Approaches

| Approach                                     | Trade-off                                                                           |
| -------------------------------------------- | ----------------------------------------------------------------------------------- |
| Separate plugin with its own type            | Isolated and safe, but users get two kinds of document                              |
| **One plugin, `format` on `Document`**       | One type for users; every reader of the body has to respect the format              |
| Replace CodeMirror, convert all documents    | Drops review, source view and contributed extensions, and converts everyone's data |

Rich chose the second on 2026-12-21.

## What the storage does

Measured on 2026-12-21 with Automerge, Wordgard 0.7.0 and the package's own `spans.ts`, in Node with no DOM:

| Action by code that does not know the format | Result on a rich document                                     |
| -------------------------------------------- | ------------------------------------------------------------- |
| Read `content` as a string                   | Readable text, one U+FFFC per block, formatting absent        |
| Find and replace                             | Applied correctly; surrounding formatting kept                |
| Append markdown                              | Kept as text: `## New` becomes a paragraph, not a heading     |
| Assign the whole string                      | All formatting lost                                           |
| Merge with a concurrent rich edit            | Both edits kept                                               |

So a missed reader, or a peer on an older version, degrades a rich document instead of destroying it. Whole-string
assignment is the exception. Three operations do it to documents today: `update-profile` in plugin-agent, `research` in
plugin-crm and `setDocumentContent` in plugin-projects. They move to a `MarkdownContent.writeMarkdown` that respects the
format, in the same release that lets the create dialog offer rich text (Order of work, step 5). The same release adds
a gate: a document whose `format` the build does not know opens read-only, and its writers refuse it. Builds older than
that release still treat a rich document as markdown, and one that runs these operations on it keeps the text and loses
its formatting, link targets and image sources. Rich decided on 2026-12-22 to ship both in one release with no feature
flag, because no app has rich documents yet, so only rich documents made after the release are exposed, and only until
older builds reload.

## Design

### Schema

```ts
format: Schema.Literals(['markdown', 'richtext']).pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
```

- Absent means `markdown`, so stored documents need no migration and the type keeps its name and version.
- Set by `Markdown.make` and never changed afterwards.
- The body stays in the same `Ref<Text.Text>`. A rich body is Automerge rich text in `Text.content`.
- `Text` is not given a format: a body is always reached through its document. The `surface.text` surface, which
  opens a bare `Text`, stays markdown-only.

### Conversion

A new `@dxos/react-ui-document/model` entry point holds the parts that need neither React nor a DOM: the schema,
`spans.ts`, `updateDoc` (moved out of `sync.ts`, which imports the editor), and two new functions, `fromMarkdown` and
`toMarkdown`. Operations run in Node and workerd, so
going through HTML is not an option: Wordgard's HTML parser needs a browser.

Markdown is parsed to mdast (`remark-parse` and `remark-gfm` are already in the catalog; the matching serializer is
not) and mapped to and from Wordgard nodes. Object links and embeds map to the `echo:` links that markdown documents
use.

Markdown has no form for colour, background, underline, super- and subscript, alignment, text direction or image
size. `toMarkdown` drops them, so it is a view of the document, never its stored form.

### Reading and editing

- `MarkdownContent.readMarkdown(document, text)` returns markdown for either format. The readers and writers live in
  their own `@dxos/plugin-document/MarkdownContent` module, not in `Markdown`, so the many modules that import only
  the type do not load remark. Every direct read of a document's body moves
  to it. By grep, 88 non-test files follow some `content` ref and 40 of them also name `Markdown.Document`; the audit
  starts with those 40. The rest mostly read other types that own a `Text` (outlines, slides, specs, code files).
- `Update` applies its find-and-replace to the markdown view, block by block. Blocks whose markdown is unchanged keep
  their original nodes; only changed blocks are parsed again. An edit can therefore lose colour or alignment only in
  the block it touched. `Update` reads the view and writes it back in one synchronous step, so no peer edit can land
  in between, and `updateSpans` diffs against the current text, so peer edits made before the read are kept. Writing
  at older heads is not needed, and Automerge 3.5's `updateSpans` throws inside `changeAt` once the text has grown
  since those heads (measured 2026-12-22).
- `Create` keeps producing markdown.
- `Open` returns the markdown view, so agents see one format.
- Export and print go through `toMarkdown`. The `serializer` in `util.tsx` would flatten a rich body; no import of it was
  found, so it is deleted rather than extended.
- Branch, checkpoint, suggest and merge operations fail on a rich document with an error that names the format.

### Editor

`surface.document` and the card surfaces split on the format. Rich documents get a `DocumentArticle` container:
`DocumentEditor` with its toolbar, Automerge binding, awareness, and object links and embeds drawn as they are in
markdown documents. It takes the read-only state and the toolbar setting. View modes and the CodeMirror settings do
not apply to it.

`plugin-review` offers comments per typename and history per type. Both need to look at the object as well, so that a
rich document does not show controls that do nothing.

### Creating one

Rich text is not experimental (Rich, 2026-12-21): the create dialog always offers the format. The default stays
markdown, so agents, specs and existing workflows are unchanged (our call; a per-user default setting can follow).
A "Copy as rich text" action makes a new document from a markdown one and leaves the original alone.

Because every user can create a rich document from the first release, that release includes comments (below) and the
`/` and `@` lists. A rich document without them would look broken next to a markdown one.

### Comments

Rich documents keep the anchor that markdown documents use: `from:to`, two Automerge cursors into `Text.content`.
The rich body lives in that same string (each block marker is one character of it), so a cursor into it is as stable
as one into markdown. What stays unchanged:

- `AnchoredTo` relations, threads, `CommentOperation.*`, the comments companion, notifications and the `Locator`
  contract.
- `CommentConfig` for `org.dxos.type.document` (`anchored`, `multi-range`).
- Anchor preservation across an agent's turn (`anchor-preservation.ts`), which diffs the stored string before and
  after; it works on the rich string as it is.

What changes:

| Part | Change |
| ---- | ------ |
| Position mapping | `toCursor` and `fromCursor` move from `awareness.ts` to `positions.ts` in the `model` entry point. A Wordgard position goes through `positionToIndex` to `A.getCursor`, and back through `A.getCursorPosition` and `indexToPosition`. |
| End of text | A cursor names the character after it, so a range that ends the text is stored as `end`, which later resolves to the new end and takes in appended text. Markdown comments have the same gap (`toCursor` in `echo-client`); the fix goes there, for both formats. A range's end is stored as Automerge's own cursor for its last character with `move: 'before'` (`A.getCursor(doc, path, start, 'before')`, where `start` is the last character's first UTF-16 unit; a `-`-prefixed cursor). Only a range that ends the text is stored this way; every other end keeps today's cursor, which older peers read correctly. `fromCursor` resolves it to index `i`. If the character is still there (`A.getCursor(doc, path, i, 'before')` returns the same cursor), the end is `i` plus that character's width (two UTF-16 units for a surrogate pair). If it was deleted, `i` is the surviving character before it, and the same cursor without its `-` resolves to the one after it, `j`. When `j > i` a character precedes it and the end is `i` plus that character's width; otherwise none does and the end is `i`, which is 0. Text appended later does not move it. Measured with Automerge 3.5.0, 17 cases: `abc` stays 3 when text is appended and becomes 2 when `c` is deleted, whether `X` is appended before or after the deletion; `a😀` is 3, and 1 once the emoji is deleted; `xa` becomes 1 when `a` is deleted; a comment on `a` collapses (start and end equal) when `a` is deleted, before or after `b` is typed. `end` stays for an empty range at the start of an empty text. An older `fromCursor` reads the cursor natively and lands one character short; for a one-character comment at the end of the text that is an empty range, which an older peer's delete would clear through `commentSync` for everyone. So the decoder ships one release before the writer, and only builds older than the decoder can still clear such an anchor; that is accepted. |
| `commentSync` (plugin-review) | Split in two. An editor-agnostic comment source holds the ECHO side: the anchor query, drafts, branch scoping, `getName`, and the create, delete, update, select and activate handlers. The existing CodeMirror `comments()` and a new Wordgard `comments()` both take that source. |
| Wordgard `comments()` (react-ui-document) | A state field of `{ id, from, to }` mapped through each change; `Decoration.Range` wrappers with `data-current`; the `Mod-'` command and a toolbar button that turn the selection into a cursor range and call `onCreate`; a click on a highlight calls `onActivate`; caret moves call `onSelect` with the nearest thread (debounced, as now); a range that collapses to empty calls `onDelete`. No ECHO import. |
| Thread name | `getTextInRange` returns the stored text, so a range across blocks holds U+FFFC. The name replaces each marker with a space. |
| `CommentOperation.Create` with `range` | Agents read the markdown view, whose offsets are not stored indexes. `toMarkdown` returns a map from view offsets to stored indexes for each text run, and `Create` maps the range through it. A range that starts or ends inside markdown syntax (`**`, `[`) moves to the nearest text. |
| Extension slot | Rich documents get their own `ExtensionProvider` capability, given the document and its accessor. Comments are its first user; the slot other plugins use later (Order of work, step 6). |
| Locator | The rich article's `reveal` maps the anchor with `fromCursor` and `indexToPosition`, selects it and scrolls it into view. |
| Toolbar state | The rich article publishes "selection overlaps a comment" to `CommentState.toolbar`, as the markdown extension does. |

Not in the first release: suggestion mode and branch-scoped comments, since rich documents have no branches. The
review branch is always main.

As built, where it differs from the table:

- End of text: only the decoder shipped (`fromCursor` in `echo-client`). Rich comments that end the text are stored
  as `end`, the same gap markdown comments have, until the writer ships in a later release.
- Locator: the rich article registers its editor in `MarkdownCapabilities.RichEditors`, keyed as `EditorViews` is.
  An entry carries `reveal` and `createComment` callbacks rather than the editor, since `ScrollToAnchor` is bundled
  for EDGE and must not import Wordgard or `react-ui-document`'s editor entry point.
- Toolbar button: the object's existing "add comment" action calls the registered `createComment`, as it calls the
  CodeMirror command for markdown; the formatting toolbar gets no button of its own.
- Toolbar state: not published. Nothing reads `CommentState.toolbar`; the markdown extension's writer is the only use.
- `Create` with `range`: `viewRangeToCursorRange` in `react-ui-document/model` reads the stored spans, builds the
  markdown view and maps the range through `viewToStored`. plugin-review reaches it as `richRangeToAnchor` in
  `plugin-document/MarkdownContent`.
- Wiring: plugin-review contributes `MarkdownCapabilities.RichCommentProvider`, the thread source without the editor
  extension, and the rich article builds `comments()` from it. A published plugin cannot depend on the private
  `react-ui-document`, so plugin-review imports nothing from it or from Wordgard.
- Range edges: text typed at a comment's start stays outside it and text typed at its end joins it, which is where its
  stored cursors resolve, and the markdown editor does the same.
- Deletion: only a local edit reports a comment deleted. A peer's edit is applied as one reconciled replacement that can
  span words it did not touch, so after one the editor resolves every anchor from its cursors again; an anchor whose
  text has not arrived yet resolves then too. Undoing a deletion restores the comment and stores its anchor again.

Tests:

- Node, no DOM: a cursor range made from a Wordgard selection survives a concurrent edit before it and resolves to the
  moved text; a range across two blocks names the thread with a space where the marker was; a range that ends the
  text keeps its end when a paragraph is appended, ends at the text's end after its last character is deleted,
  ends after a final emoji, not inside it, keeps its end when its last character is deleted and then text appended,
  and collapses when its only character is deleted, before or after other text is typed.
- `Create` with a markdown-view range on a rich document anchors to the same words the agent quoted, including after
  bold text and a link.
- A story with two editors on one rich document: a comment made in one highlights in the other, and clicking it marks
  the thread current.

### Rename

| Item                                                        | Change                                               |
| ----------------------------------------------------------- | ---------------------------------------------------- |
| Folder, package, moon project                               | `plugin-markdown` to `plugin-document`               |
| `MarkdownPlugin`                                            | `DocumentPlugin`                                     |
| Display name                                                | "Documents"                                          |
| `MarkdownArticle`, `MarkdownCard`, `EditableMarkdownCard`   | `DocumentArticle`, `DocumentCard`, `EditableDocumentCard` |
| `MarkdownSettings`, capability `MarkdownContainer`          | `DocumentSettings`, `DocumentContainer`              |
| `MarkdownEditor`                                            | Kept: it is the CodeMirror markdown editor           |
| `Markdown`, `MarkdownOperation`, `MarkdownCapabilities`     | Kept: they describe markdown, and `Document` is a DOM global |
| Plugin key `org.dxos.plugin.markdown`                       | Kept                                                 |
| `org.dxos.operation.markdown.*`, `org.dxos.skill.markdown`  | Kept                                                 |

The plugin key is saved in three places: local settings, synced settings, and the list of enabled plugins. Changing it
would reset the first two and drop the plugin from the third. There is no alias mechanism for plugin keys. Operation
and skill keys are saved in users' agents, skills and projects.

The cost is a key that does not match the package name. Two earlier renames (dxos/dxos#12380, dxos/dxos#12723) changed
the key without a migration, but those plugins held far less saved state.

## Constraints

- `@dxos/plugin-markdown` is published on npm and 24 public packages depend on it. `@dxos/plugin-document` needs a
  first publish and a trusted publisher before a release. `@dxos/react-ui-document` is private today and needs the
  same before a public plugin can depend on it.
- The edge repo pins `@dxos/plugin-markdown` in its catalog and moves to the new name with its next version bump.
- Wordgard is 0.7.0 and pre-1.0. The stored form is ours (`spans.ts`), but node names come from its schema, so an
  upgrade that renames a node needs a mapping there.

## Order of work

1. **Rename.** Mechanical, no behaviour change, its own PR: 549 files mention the package and 233 import it.
2. **Conversion.** `react-ui-document/model` with round-trip tests and the view-to-stored offset map. Independent of
   the rename.
3. **Comments.** The `commentSync` split, Wordgard `comments()`, and the rich extension slot. Independent of the format
   field: it can be built against the `react-ui-document` stories first.
4. **Suggestions.** The `/` and `@` lists. `suggestions()` and `SuggestionPopover` exist in `react-ui-document`, with a
   story (`ui/react-ui-document/Suggestions`); the plugin supplies the block commands and the object search that the
   markdown editor's menus use.
5. **Format.** The schema field, reader audit, operations, `DocumentArticle`, and the format in the create dialog.
   Rich text reaches users only with this step, so 3 and 4 land before it.
6. **Later.** Search, and other plugins' extensions through the slot. Each is its own change.

## Tests

- Round trip: markdown to rich and back for every construct the markdown editor supports, and rich to spans and back.
- `Update` on a rich document: an untouched coloured paragraph is unchanged; a peer's edit delivered between the
  read of the view and the write survives.
- A document stored without `format` opens in CodeMirror and its body is byte-for-byte unchanged.
- After the rename, a profile saved by the old build keeps its settings and the plugin stays enabled.
- A story for `DocumentArticle` with two peers.
- Comment tests are listed under Comments.

## Left to the builder

- How the block-level diff in `Update` pairs old and new blocks.
- Whether the comment and history checks become a predicate on the existing capability or a new one.
- The shape of the view-to-stored offset map (per text run is enough for comments and `Update`).
