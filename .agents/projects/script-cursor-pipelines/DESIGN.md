# Script pipelines on the existing Cursor pattern — Design

## Goal

A pipeline script, the kind the Pipeline skill teaches and the seven routine templates ship, reads the new items of
a feed and advances its position the way the rest of the codebase already does:

- the connector syncs (`@dxos/link` `Cursor.layer` → `Cursor.commit` sink);
- Inbox's mailbox passes (classify, analyze, summarize: `FeedCursor.findOrCreateFeedCursor`, `Cursor.advance` in the
  `Pipeline.run` sink, `Cursor.recordError` on failure).

There is no new pipeline-position API for scripts. A script is one `Effect` pipe:

1. read the items past the Cursor;
2. run the stages;
3. `Stream.grouped`;
4. a `Pipeline.run` sink that calls `Cursor.advance` page by page.

## The shape every script takes

```ts
import { Cursor } from '@dxos/link';

export default SenderCounts.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      // ...resolve the mailbox / sheet / board from input, or the space's own...
      const position = yield* Database.load(cursor); // the routine's org.dxos.type.cursor
      const feed = yield* Database.load(mailbox.feed);

      // Only the items past the Cursor, in feed order.
      const range = position.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(feed, Query.select(Filter.and(range, Filter.type(Message.Message)))).run;

      return yield* Stream.fromIterable(messages).pipe(
        InboxStage.senderCounts({ counts, save }),
        Stream.grouped(PAGE),
        // Advance per page, after the page's work is saved, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: 'Sender counts',
          sink: (page) => Effect.sync(() => Cursor.advance(position, Feed.getCursor(page.at(-1)))),
        }),
        Effect.onError((cause) =>
          Effect.sync(() => {
            if (!Cause.hasInterruptsOnly(cause)) {
              Cursor.recordError(position, Cause.pretty(cause).slice(0, 500));
            }
          }),
        ),
      );
    }),
  ),
);
```

The snippet is illustrative. Check the exact `Feed.query` / `Filter.feedCursor` usage against
`packages/core/compute/pipeline/src/Source.ts` (`feed`, lines ~160–210), which already does this read correctly,
paging included, and copy it.

## Facts the design rests on (checked 2026-12-10)

| Fact | Where |
| --- | --- |
| The routine's position object and `@dxos/link`'s `Cursor` are one type, `org.dxos.type.cursor@0.2.0`. | `link/src/Cursor.ts:91`; `plugin-routine/src/util` `ensurePipelineCursor` |
| `Cursor.advance(cursor, max?)` sets `max` and `lastTick` and clears `lastError`; `Cursor.recordError` sets `lastError`. | `link/src/Cursor.ts:170-185` |
| The routine's Processed count and Reset read `cursor.max` as a **feed position** (`Feed.Cursor`), not an epoch key. | `plugin-routine` `usePipeline.ts:110-129`; `reset-routine.ts` (`Source.reset`) |
| `@dxos/link` depends only on echo, invariant, pipeline and schema, so a script can load it. | `link/package.json` |
| `@dxos/link` is **not** served to scripts today, locally or on EDGE. | `plugin-script/src/runtime/modules.ts`; `edge-compute/src/script-runtime/packages.ts` (`SCRIPT_RUNTIME_PACKAGES`) |
| A new entry in `SCRIPT_RUNTIME_PACKAGES` breaks EDGE's next catalog bump unless `compute-service` declares the package too (its `dependencies.test.ts`). | comment at the top of `packages.ts` |
| `Pipeline.run({ name, sink })` taps the sink per element, so with `Stream.grouped(n)` before it the sink runs once per page. | `pipeline/src/Pipeline.ts:45-68` |

## Decisions

- **Position key = feed position** (`Feed.getCursor(item)`), not the message's created date as classify-mailbox
  uses. The routine UI (Processed, Reset) and `Source.reset` already read `max` as a feed position, and feed order is
  the order a feed trigger fires in.
- **Advance per page in the sink**, the connector-sync and classify behaviour: a run that fails partway keeps
  what it finished and never bills the model for those messages again. The stages still skip work already saved, so a
  replayed page stays harmless.
- **`Source.feed` stays for now** but leaves the skill, the advice and the templates. Removing it, along with
  `Source.Input` and `CursorsAnnotation`, is a later cleanup once no script in the wild uses it. Keep `Source.reset`,
  which Reset uses.
- **`Source.Input` stays as the input schema**: it is just `{ cursor?: Ref<Cursor>, event?: any }`, which is what
  the routine binds. If the `@dxos/link` dependency of `@dxos/pipeline` would cycle, keep it where it is.
- **Without a cursor** (a run by hand, outside a routine) the script reads the whole feed and advances nothing.
  Each template must handle `cursor === undefined`.

## Out of scope

- The stopped `Source.commit` / `Items` API: worktree `.claude/worktrees/agent-a2dccd841713bcca1`, commits
  `567d3be1d83` and `6afd4d32221`. Abandoned: do not merge it or build on it.
- A real script linter. `adviseScript` stays a regex advisory.
