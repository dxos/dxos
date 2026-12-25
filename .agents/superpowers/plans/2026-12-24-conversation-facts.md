# Conversation facts implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract RDF facts from chats and mailboxes through one background pipeline, and show them beside the conversation.

**Architecture:** A new package holds `analyze`, which brings the space's memory in line with a feed of `Message`s. A
plugin-brain operation runs it from a routine, and `AnalyzeMailbox` calls it too. The Facts companion queries by conversation.

**Tech stack:** Effect, ECHO feeds, `@dxos/echo-memory`, `@dxos/pipeline-rdf`, plugin-routine, Storybook.

**Spec:** [conversation facts design](../specs/2026-12-24-conversation-facts-design.md)

## Global constraints

- New package `@dxos/pipeline-conversation` is `"private": true`; workspace deps are `workspace:*`.
- No casts to silence types. `pnpm format` before each commit. Effect over Promises.
- A fact's source is always the message's ECHO URI. Context is the 8 messages before it. A run looks back 100 messages.
- A message is skipped after 3 failures until its text changes.
- Commit titles are `scope: description`.

## Review focus

1. An edit that removes every fact from a message: its old facts go (Task 3).
2. The model fails on one message of a batch: the others are stored, and it is retried on the next run (Task 3).
3. A reply that says only "yes, let's do that": the model sees what it answers (Task 2).
4. Two people press the button at once: one routine stays enabled (Task 4).
5. An email read by the old pipeline: its old facts do not stay beside the new ones (Task 3).

### Task 1: Memory can scope and replace

**Files:** modify `echo-memory/src/{Fact,Mapping,Graph,MemoryQuery,MemoryService,Sparql}.ts`,
`echo-memory-sqlite/src/RdfMemory.ts`; tests beside them.

**Produces:** `Attribution.conversation?`, `FactQuery.conversation?`, `PutOptions.replaces?: SourceUri[]`,
`PutOptions.read?: ReadCursor | ReadCursor[]`.

- [ ] Tests: a fact round-trips with its conversation, and two conversations never share a graph; `facts({ conversation })`
  returns only its facts; `put(next, { replaces: [m1] })` leaves only `next` for `m1` and keeps `m2`;
  `put([], { replaces: [m1] })` also clears `m1`'s read cursor and the `skos:example` quoting it; an unacknowledged event
  carrying a replaced fact is gone, and a goal over the remaining facts still holds; a second replica ends with the same facts.
- [ ] Run them: they fail. Implement. A removal deletes the source's graphs, their provenance quads and matching events, then
  rebuilds the evaluator through `hydrate`; `applyRemote` does the same when a batch deletes. Run: they pass. Commit.

### Task 2: The extractor sees earlier messages

**Files:** modify `pipeline-rdf/src/internal/stages/extract.ts`, `pipeline-rdf/src/stages/extract-facts.ts`; test
`pipeline-rdf/src/stages/extract-context.test.ts`.

**Produces:** `ExtractDocument.context` reaches the model in the single and transcript requests.

- [ ] Tests, with a scripted model that records its prompt: the context appears under "Earlier messages, for context only";
  a fact whose quote is only in the context is dropped; with no context the prompt is byte-identical to today's.
- [ ] Implement, run, commit.

### Task 3: `@dxos/pipeline-conversation`

**Files:** create `packages/core/compute/pipeline-conversation/{package.json,moon.yml,tsconfig.json,vite.config.ts,README.md}`,
`src/{index,Profile,analyze}.ts`, `src/analyze.test.ts`.

**Produces:** `Profile`, `Profile.chat`, `Profile.email`, `Profile.transcript`, `analyze(conversation, options)`,
`forConversation(subject, message?)`.

- [ ] Tests over a real ECHO feed and an in-memory memory with a scripted model: new; edited; edited to nothing; deleted;
  unchanged makes no model call; reactions and assistant messages are skipped; `since` leaves older messages alone even
  when edited; one failing message; skipped after 3 failures, read again once edited; email scopes by thread and replaces
  facts stored under the RFC message id.
- [ ] Implement, run, commit.

### Task 4: Operation, routine and the email move

**Files:** modify plugin-routine's `util/wire.ts`, plugin-meeting's `ExtractionRoutine.ts`, plugin-brain's
`types/BrainOperation.ts`, `operations/{BrainOperationHandlerSet,analyze-mailbox}.ts`; create
`operations/analyze-conversation.ts`, `src/ConversationRoutine.ts`; delete pipeline-email's `fact-pipeline.ts` and
`stages/extract-facts-commit.ts` with their tests; move the stories-brain harness and `feed-facts.test.ts` to `analyze`.

**Produces:** `Wire.ensureRoutine({ key, make })`; `BrainOperation.AnalyzeConversation` with input `{ subject, since? }`;
`ConversationRoutine.{find,ensure,setEnabled}`.

- [ ] Tests: `ensure` twice makes one; two created apart leave the oldest enabled; `AnalyzeMailbox` twice reads each email
  once; plugin-meeting's existing tests still pass.
- [ ] Implement, run, commit.

### Task 5: Companion

**Files:** modify plugin-brain's `app-graph-builder.ts`, `react-surface.ts`, `FactsCompanion/*`, `translations.ts`,
`PLUGIN.mdl` (with a changelog decision), `react-ui-rdf`'s `FactViewer.tsx`.

**Produces:** Facts beside Channel, Thread and email messages, scoped, with the on/off button; `FactViewer` takes
`onSelect?: (fact) => void`.

- [ ] Tests: `queryFacts` scoped by conversation. Implement, run, commit.

### Task 6: Stories

**Files:** create `packages/stories/stories-brain/src/stories/ConversationFacts.stories.tsx` and its scripted extractor.

- [ ] `Chat`, `Email`, `TestChat` (turn on, send, see the fact; edit, see it change; delete, see it go), `TestEmail` (the other
  thread's facts are absent), and `LiveChat` and `LiveEmail` tagged `!test`.
- [ ] Look at both in a browser, then run touched packages' build, test and lint. Changeset, PR.
