# @dxos/pipeline

## 0.18.0

### Minor Changes

- a7553d3: Mailbox pipelines become routines a user can start from a template, and each routine keeps its own position in its feed.
  
  - **Routine templates.** Seven templates scaffold a pipeline over a mailbox: Sender counts (totals per sender in a sheet), Contacts from mail, Summarize every message, Draft replies, Organization research, Sales funnel (a Kanban board), and Inbox assistant, which runs every stage at once. Each starts disabled and reads only the mail past its routine's Cursor. `@dxos/plugin-sheet` exports `SheetOperationHandlerSet` and `@dxos/plugin-crm` exports `CrmOperationHandlerSet`.
  - **Pipeline position.** A pipeline routine owns an `org.dxos.type.cursor` Cursor (`Routine.cursor`), and every trigger passes it, with the event, to the script as the `cursor` input. A script declares that input with `Source.Input`, reads the items past the Cursor's `max`, and advances it with `Cursor.advance` in `Pipeline.run`'s sink after each page, so a run that fails keeps the pages it finished and records `lastError`, and the next run resumes there. A run with no Cursor reads from the start and keeps no position. Scripts can import `@dxos/link` and `effect/Cause`, and `Source.feed` is deprecated. A position kept in the feed's `CursorsAnnotation` moves into the Cursor on its first run. Create routine gives a pipeline routine its Cursor. Resetting a routine rewinds every trigger and only its own Cursor, and waits for EDGE to hold the rewound Cursor; a routine may have more than one trigger. **Breaking:** `Source.cursor` and `Source.reset` take the Cursor object instead of a feed and a name.
  - **Mail stages.** `@dxos/pipeline-email`'s `InboxStage` runs over a mailbox's new messages: `contacts`, `summaries`, `tasks`, `messageSummaries`, `drafts`, `research`, `funnel` and `senderCounts`, each skipping what an earlier run saved before it calls the model, plus `correspondents`, `threads` and `summarizedMessages` for the context they read. `@dxos/extractor-lib`'s `contactRejection` names why a sender is not made a contact, and `ownerAddresses` infers the user's address from the mail when the mailbox name is not one.
  - **Writing pipeline scripts.** The Pipeline skill teaches the read-past-the-Cursor shape, points mail pipelines at these stages, and ends with a reference generated from the pipeline operations and the mail and task schemas. WriteScript takes `edits` to change part of an existing script, and its advice flags per-item work in `Pipeline.run`'s sink, whole-feed reads and a script that never advances its Cursor. The Inbox skill's recipes use the stages and gain a `tasks` resource.
  - **Code mode.** The Effect dialect states the instructions of enabled skills in its prompt while they fit a 24,000-character budget. `print(Type)` prints a type's DXN and fields. A skill resource the registry does not hold is no longer listed and no longer fails with "Resolver is not set". The Skill Manager's `search` ranks a type first when the query is its name.
- b5c2622: `Source.feed` runs a pipeline over the items of a feed past its own named position, given the feed or a query that finds it (`Query.type(Mailbox).reference('feed')`), and `Pipeline.run`'s `sink` is optional; stages report each item they handle, and a pipeline routine's new Items tab shows one card per item with how it went through each stage. Scripts can import `@dxos/echo-memory` and are given the services their operation declares, and the Support pipeline skill builds a support inbox's pipeline a stage at a time.
- cc0397f: Pipelines: a routine marked by a new `pipeline` field on `Routine`, here backed by a script, that the assistant builds, tests against the data its feed already holds, and the user deploys. Under the routine's form, the routine article shows a pipeline's state and its last run as a horizontal chain of ObjectNavigator cards, source to sink, whose rows are the items processed out of the feed's total, each stage's in and out counts and the artifacts it created, and the outputs, with Test, Deploy, Reset, Run now and Enable in the toolbar. Run now takes the feed's next batch and moves its cursor even while the pipeline is switched off, through the new `Trigger.Manager.runPending`. `@dxos/pipeline` stages and the sink report their counts through `Stage.Reporter`, which a script run writes to the trace as `pipeline.stage` events with each stage's position in the chain, `Stage.created` lets a stage say what it made and `Pipeline.run` takes a `name` for its sink, and a trigger enabled while the dispatcher runs takes effect at once. plugin-debug adds a Follow-ups space template: an inbox and an empty task list. `ObjectNavigator.Root` takes `sideCardMode`, so cards outside the focus column can render in full.

### Patch Changes

- Updated dependencies [05d19a3]
- Updated dependencies [12ba949]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/log@0.18.0
  - @dxos/progress@0.18.0

## 0.17.0

### Patch Changes

- @dxos/log@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/progress@0.17.0

## 0.16.0

### Patch Changes

- @dxos/invariant@0.16.0
  - @dxos/log@0.16.0
  - @dxos/progress@0.16.0

## 0.15.0

### Patch Changes

- @dxos/invariant@0.15.0
  - @dxos/log@0.15.0
  - @dxos/progress@0.15.0

## 0.14.0

### Patch Changes

- @dxos/invariant@0.14.0
  - @dxos/log@0.14.0
  - @dxos/progress@0.14.0

## 0.13.0

### Patch Changes

- @dxos/log@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/progress@0.13.0

## 0.12.0

### Minor Changes

- dfce73e: Move `Progress.layer` from a static member of the `Progress` service class to a module-level export, so it reads as `Progress.layer` rather than `Progress.Progress.layer`. Breaking for anyone constructing the layer off the class.

### Patch Changes

- Updated dependencies [4aa6a33]
  - @dxos/log@0.12.0
  - @dxos/invariant@0.12.0
  - @dxos/progress@0.12.0

## 0.11.1

### Patch Changes

- @dxos/invariant@0.11.1
- @dxos/log@0.11.1
- @dxos/progress@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [f6a01e3]
  - @dxos/log@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/progress@0.11.0
