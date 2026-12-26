# useMove, PR A: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One shared answer to "where does a dropped item land", used by the Stack, Notebook, Pipeline and Kanban containers.

**Architecture:** Three pure functions resolve, nudge and apply a `Move`, which names a neighbour rather than an index. `useMove` turns them into a `DndContainerHandler`. `resolveDrop` compares the handlers' `listId` to tell a reorder from a transfer.

**Tech stack:** TypeScript, React, pragmatic-drag-and-drop, ECHO, vitest.

**Spec:** [2026-12-23-use-move-design.md](../specs/2026-12-23-use-move-design.md)

## Global constraints

- Stacked on dxos/dxos#14889. `OrderedList` and its callers are PR B and stay untouched.
- Handlers without a `listId` behave as they do today.
- A move that cannot be placed writes nothing. A move splices one item and never replaces the array.
- No casts to silence the type-checker. Comments say why, in one clause.

## Review focus

1. The list changes between the drag and the drop, so `before` is gone: nothing is written, and a source container keeps its item.
2. An item dropped where it already is, with an unloaded item beside it: nothing is written. Test in `move-items.test.ts`.
3. One board or document open in two planks: container ids must differ and `listId` must match. Test in `useMove.test.tsx`.
4. A Kanban card dragged to a column that another person just hid or deleted: the card's field must not change. Test in the Kanban handler test.
5. A handler re-created on every render would re-register each drop target mid-drag: `useMove` returns a stable handler. Test in `useMove.test.tsx`.

## Tasks

### 1. Move functions and hook

**Files:** create `packages/ui/react-ui-dnd/src/move/{index,types,resolve-move,nudge-move,move-items,useMove}.ts` with tests; modify `src/index.ts`, `src/dnd/types.ts`, `src/dnd/resolve-drop.ts` and its test, `package.json` (hitbox, for the closest edge; `@dxos/echo` as a dev dependency, for the test on ECHO arrays).

**Produces:** the types in the spec, verbatim, exported from `@dxos/react-ui-dnd`.

- [ ] Write the tests: every row of the rules table on lists of zero, one and four items; `moveItems` on a plain array, an ECHO array of refs, an array of structs holding refs, a missing `before`, the same place, and hidden items; `resolveDrop` with two views of one list, and with two lists that both hold the item.
- [ ] Run them and see them fail.
- [ ] Implement. "In place" means the next item with an id is already `before`, so an unloaded neighbour does not cause a write.
- [ ] Run `moon run react-ui-dnd:test`, then commit.

### 2. Mosaic

**Files:** modify `useDefaultColumnEventHandler.ts`, `Column.tsx`, `Board.stories.tsx`, `Placeholder.tsx` (a comment), `DESIGN.md`; delete `useEventHandlerAdapter.ts` and its test.

- [ ] `DefaultBoardColumn`: `ids` come from `model.items`, the cards shown, and `moveItems` runs on the refs.
- [ ] Carry the adapter's cases into the tests of task 1 where they are not covered.
- [ ] Update the docs example (`tile-guide-mosaic.tsx`, `board.mdx`) and the `Docs` story that mirrors it.
- [ ] Run `react-ui-mosaic:test`, `:test-storybook` and the Playwright spec, then commit.

### 3. Stack and Notebook

**Files:** modify `StackArticle.tsx`, `NotebookStack.tsx`; create a test in `plugin-stack` for a collection with one ref that has not loaded.

- [ ] Move up and Move down call `nudgeMove` and the same commit as a drop. `getSectionId` returns `undefined` for a ref that has not loaded.
- [ ] Build and test both plugins, then commit.

### 4. Pipeline

**Files:** modify `PipelineComponent.tsx`, `PLUGIN.mdl`.

- [ ] `onMove` runs `moveItems` with `insert`; `onRelease` removes the column. The container id gets a per-mount suffix.
- [ ] Build and test, then commit.

### 5. Kanban

**Files:** modify `useKanbanColumnEventHandler.ts`, `useKanbanItemEventHandler.ts` and their callers; create a browser test beside `useKanbanBoardModel.browser.test.tsx`.

- [ ] Test first: in `[a, b, c, d]`, `a` dropped on the lower half of `b` gives `b a c d`, and on `c` gives `b c a d`.
- [ ] Container ids get a per-mount suffix: two boards with the same column values collide today.
- [ ] Build, test, run the Playwright spec, then commit.

### 6. Verify and open the PR

- [ ] Drag with a real pointer in each of the four containers, driven by Playwright.
- [ ] Build, lint and test every changed package and the other users of `resolveDrop` (`plugin-assistant`, `plugin-code`, `plugin-inbox`, `plugin-space`).
- [ ] `pnpm format`, changeset, draft PR with base `quirky-borg-2d9acd`.
