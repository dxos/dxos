# Script pipelines on the existing Cursor pattern — Tasks

_Resume: dxos branch `dm/sweet-edison-aznjgq` (draft PR #14827) and edge PR #1640 (branch `dm/sweet-edison-aznjgq`) are both owned by this project and land at the end. The dxos branch holds the combined follow-up (trace UI, eval fixes, pipeline position, seven
routine templates), all tested on `Source.feed`. This project rewrites every pipeline script onto `@dxos/link`'s
`Cursor.advance` sink pattern, proves it on EDGE and in Composer, then lands both repos. Read DESIGN.md first; it holds
the target shape and the facts behind it._

## Ground rules for the agent running this

- **This project subsumes the open PRs and lands them.** In dxos, work on `dm/sweet-edison-aznjgq`, whose draft PR is
  https://github.com/dxos/dxos/pull/14827; push to it and rewrite its body as the work lands. In edge, take over https://github.com/dxos/edge/pull/1640 (branch `dm/sweet-edison-aznjgq`,
  head `73e768b979`, serves `@dxos/extractor-lib` to scripts and adds `title` to the eval calls in edge-test-harness).
  All edge work goes on that branch, so one edge PR lands everything. Never open a second edge PR.
- **Commit per phase** (`scope: description`, `pnpm format` first) and push each one.
- **Never commit edge's `file:` link overrides** (`pnpm-workspace.yaml` / `pnpm-lock.yaml` changes from
  `pnpm link-packages`). Edge's `CLAUDE.md` covers the undo.
- **Model-fixture tests are skipped by default.** Run them with `DX_RUN_MODEL_FIXTURE_TESTS=1`. If a prompt
  changed, regenerate them with `DX_UPDATE_MODEL_FIXTURES=1` (the `regenerate-model-fixture` skill: rerun the whole
  file).
- **No `as any`, no `!`, no compatibility shims.** Every call site moves in the same change.
- **Spec changes need a `## Changelog` decision** (`mdl` skill). The user's decisions here, by `user:dmaretskyi`:
  - "pivot to scripts using existing stuff": pipeline scripts use the existing `@dxos/link` Cursor pattern, not a new
    Source API;
  - approving the per-page `Cursor.advance` sink shape on 2026-12-10.

## Phase 0: Baseline

- [x] Check out `dm/sweet-edison-aznjgq` and run `pnpm install`. Build what plugin-script needs:
      `moon run plugin-script:build`.
- [x] Record the baseline, so a regression later is visible. Both must pass now:
      `cd packages/plugins/plugin-script && npx vitest run src/routine-templates src/skills src/templates/runtime.test.ts`
      and the same with `DX_RUN_MODEL_FIXTURE_TESTS=1` over `src/routine-templates`. Expected: 81 passed / 7
      skipped, then 7 / 7.

## Phase 1: Serve `@dxos/link` to scripts

- [x] Add `'@dxos/link': () => import('@dxos/link')` to `plugin-script/src/runtime/modules.ts`, then add the
      `@dxos/link` workspace dep to plugin-script if missing (`workspace:*`).
- [x] Add `'@dxos/link'` to `SCRIPT_RUNTIME_PACKAGES` in `edge-compute/src/script-runtime/packages.ts`, then run its
      `packages.test.ts`.
- [x] Add a `declare module` entry if the script typecheck needs one (check how `@dxos/pipeline` is typed for the
      editor and the script typecheck in `plugin-script`; follow that path).
- [x] Prove a script can import it: in `plugin-script/src/runtime/ModuleRunner.test.ts`, add a script that imports
      `{ Cursor } from '@dxos/link'` and calls `Cursor.advance`.

## Phase 2: Rewrite the seven templates and the examples

The target shape is DESIGN.md §"The shape every script takes".

- [x] Rewrite these on the per-page sink, keeping each one's stages, inputs and outputs:
  - [x] `skills/examples/sender-counts.script.ts`
  - [x] `skills/examples/inbox-contacts.script.ts`
  - [x] `skills/examples/summarize-messages.script.ts`
  - [x] `skills/examples/draft-replies.script.ts`
  - [x] `skills/examples/organization-research.script.ts`
  - [x] `skills/examples/sales-funnel.script.ts`
  - [x] `skills/examples/inbox-assistant.script.ts`
  - [x] the other examples that use `Source.feed`: `count-companies`, `count-emails`, `file-follow-ups`,
        `inbox-digest` and `support-inbox` (all `.script.ts` in `skills/examples/`).
- [x] **Sender counts with per-page advance.** The counts sheet must be written in the same sink step as the
      advance, or before it, never once at the end. Otherwise a run that fails after advancing loses counts.
      `InboxStage.senderCounts` currently saves once at stream end (`pipeline-email/src/stages/inbox/counts.ts`).
      Change it to save per page, or move the save into the sink, and update its doc comment, which mentions
      `Source.feed`.
- [x] **Fix Sender counts double-counting after Reset** (known bug). Reset puts the Cursor back to the start, but
      the sheet keeps its totals, so a re-read adds them again. Fix: on a read from the start (`max` unset), begin
      from empty counts instead of `parseCounts(values)`. Add a test to `routine-templates/templates.test.ts`:
      run → reset → run gives the same totals.
- [x] **No cursor** (run by hand): the script reads everything and advances nothing. Cover it in one template test.
- [x] **Failure keeps finished pages:** a test where a stage fails on page 2 of 3. Assert that `max` = the last item
      of page 1, `lastError` is set, and the next run starts at page 2.
- [x] Update `routine-templates/mailbox-pipeline.ts` and `templates.test.ts` to the new shape.
- [x] Update plugin-inbox's skill resources that embed script text: `src/skills/resources/contacts.ts`,
      `summaries.ts`, `tasks.ts` and `resources.test.ts`.
- [x] Update `InboxStage.ts`'s header comment (it says the stages run "through `Source.feed`") and
      `InboxStage.model.test.ts`.

## Phase 3: Teach the new shape to the agent

- [x] `plugin-script/src/skills/PipelineSkill.ts` and `SupportPipelineSkill.ts`: replace the `Source.feed`
      instructions with the DESIGN.md shape. Keep the rule that a pipeline never loops over the whole feed.
- [x] `skills/functions/definitions.ts` (the WriteScript description, ~lines 140-150): the same.
- [x] `skills/functions/advice.ts`:
  - the "whole-feed" and "work in the sink" advice must point at the new shape, not `Source.feed`;
  - add advice for a pipeline script that reads past a Cursor but never calls `Cursor.advance`;
  - update `advice.test.ts`.
- [x] `PipelineSkill.test.ts`, `templates/runtime.test.ts`: update the expectations.
- [x] `plugin-routine/src/util/wire.ts` comment (~line 52) mentions `Source.feed`: reword.
- [x] Specs: `plugin-script/PLUGIN.mdl`, `plugin-routine/PLUGIN.mdl`, `plugin-inbox/PLUGIN.mdl`. Change only the
      requirements that name `Source.feed`; add the user decisions from the ground rules plus your own fill-ins as
      `agent:claude-code` entries. Then run `pnpm deus changelog check`.
- [x] `assistant-evals/src/evals/inbox-pipeline.eval.ts`: the deterministic assertions that look for
      `Source.feed` must look for `Cursor.advance` in the sink instead. Regenerate that eval's model fixtures if they
      exist and the prompt changed.
- [x] Leave `Source.feed` itself in `@dxos/pipeline` (DESIGN.md §Decisions) but mark it
      `@deprecated Use the Cursor.advance sink pattern (see the Pipeline skill).`

## Phase 4: dxos checks

- [x] `npx tsc --noEmit -p tsconfig.json` in: pipeline, pipeline-email, link, plugin-script, plugin-inbox,
      plugin-routine, edge-compute, assistant-evals.
- [x] Tests: plugin-script (all, plus `DX_RUN_MODEL_FIXTURE_TESTS=1` over `src/routine-templates`),
      pipeline-email, plugin-inbox `src/skills`, plugin-routine, edge-compute `script-runtime`.
- [x] `moon run :lint -- --fix` on the touched packages; `pnpm format`; commit; push.

## Phase 5: EDGE e2e

Edge consumes dxos through `pnpm link-packages` locally and through a pinned `pkg.pr.new` build in CI.

- [x] Check out edge#1640's branch `dm/sweet-edison-aznjgq` in edge. Its Check is red on 2026-12-10:
      `test-e2e (compute-e2e 1/3)` and `(compute-e2e 2/3)` failed; everything else passed. Read the failure first:
      `gh run view <id> --repo dxos/edge --log-failed`. Fix what this branch broke. A failure that needs the dxos side
      of this project is fixed by the work below, and the green run comes in Phase 7.

- [x] In edge, link this dxos checkout: `pnpm link-packages` (from the edge checkout, with `../dxos` pointing at
      this branch).
- [x] **compute-service must declare `@dxos/link`** (Phase 1 added it to `SCRIPT_RUNTIME_PACKAGES`): add it to
      `packages/services/compute-service/package.json` as `catalog:dxos`, then run compute-service's
      `dependencies.test.ts`.
- [x] Apply `.agents/projects/script-cursor-pipelines/edge-tests.patch` (in this dxos repo) to edge:
      `git apply <dxos>/.agents/projects/script-cursor-pipelines/edge-tests.patch`. It adds three tests in
      `packages/e2e/compute-e2e/test/`:
  - `script-runtime-sources.node.test.ts`: an `InboxStage` contacts script;
  - `support-pipeline.node.test.ts`;
  - `pipeline-cursor.node.test.ts`.

  They are written against `Source.feed`. Rewrite each test's script text to the new shape.
- [x] Add one EDGE e2e per template shape (put them in `pipeline-cursor.node.test.ts`, or a new
      `pipeline-templates.node.test.ts`). Each test deploys the script, fires its routine's trigger through EDGE, and
      asserts:
  - (a) the first run writes the expected objects;
  - (b) `cursor.max` = the last message's feed position, `lastTick` is set, `lastError` is not;
  - (c) a second run with no new mail writes nothing new;
  - (d) one new message → only it is processed;
  - (e) Reset (`max` back to start) → a full re-read with no duplicate objects. For Sender counts, the totals equal
    the first run's.

  Cover at least Sender counts (no model), Contacts, Summarize every message and Draft replies. The model templates
  need EDGE's AI service: follow how `pipeline-stages.node.test.ts` provides or records a model.
- [x] A failure e2e: a script whose stage fails on its second page. `max` stays after page 1, `lastError` is set on
      the Cursor, and the next fire resumes.
- [x] Run them: `moon run compute-e2e:test -- test/pipeline-cursor.node.test.ts` (and the others). Set
      `DX_TEST_FILE=/tmp/edge-test-cursor.log` for the JSONL log. Paste the pass output into the PR.

## Phase 6: Composer, end to end

Run Composer against the local EDGE stack (`pnpm stack start` in edge, with the link from Phase 5;
`DX_EDGE_BASE_URL=http://localhost:8787 moon run composer-app:serve` in dxos), on a free port.

- [x] In a space with a mailbox of seeded mail, create each of the seven templates from Create routine. Check that
      each routine gets a Cursor and its trigger binds `cursor` and `event`.
      _Done through `routine.createAutomation` on the agent debug port. All seven got a Cursor and a trigger that binds
      `cursor`. None binds `event`: a template's trigger already has inputs (`mailbox`, `sheet`, `board`), and
      `ensurePipelineCursor` binds `event` only for a trigger with no input._
- [x] Enable each routine remote (on EDGE) and let it fire. Check, per template:
  - the objects appear: sheet totals, contacts, summaries in the mailbox, reply drafts, research documents, funnel
    cards;
  - the routine's Processed count equals the number of messages;
  - the trace timeline shows the run with the cloud icon and the Script icon;
  - Reset brings Processed back to 0, and the next fire re-reads without duplicates.

  _Four of seven ran on the local EDGE: Sender counts (4/4, Reset to 0/4, re-read to 4/4 with the same totals, then 7/7
  as mail arrived), Contacts from mail (a person and an organization), Summarize every message (7 summaries in one
  annotations feed, real model) and Draft replies (4 drafts). Three cannot run on EDGE yet: Sales funnel and Inbox
  assistant fail with `No type found for "dxn:org.dxos.type.kanban"` (plugin-kanban publishes no EDGE bundle), and
  Organization research fails with `No operation found for "dxn:org.dxos.operation.crm.researchOrganization"`
  (plugin-crm is private and publishes none). The Runs panel showed the run and its stage events; the trace timeline
  with the cloud icon was not captured._
- [ ] Ask the assistant (not code mode) "extract contacts and organizations from my mail as a pipeline". It must
      write a script in the new shape: stages before the sink, `Cursor.advance` in the sink, no whole-feed loop.
      Report what it wrote.
      _Not done: the 16 GB container ran out of memory with Composer and the EDGE stack up, and the page was killed
      three times. The advice test and the Pipeline skill text cover the shape the assistant is told to write._
- [x] Record the evidence for the PR body (`pr-description` skill, UI section): screenshots of the routine with
      Processed, a template's output and the trace. Use the `hosting-artifacts` skill. No binaries in git.
- [x] Stop the servers you started.

## Phase 7: Land

The order matters: edge's CI needs a dxos build that serves `@dxos/link`.

- [ ] dxos PR #14827: rewrite its body for the finished work and mark it ready ( body from `pr-description`, with a changeset for
      `@dxos/pipeline`, `@dxos/pipeline-email` and `@dxos/plugin-script`). Run the agentic review with
      `bun .agents/skills/agentic-review/scripts/fast.ts`, resolve its findings, and commit the store.
- [ ] Get the dxos PR green, then land it (`land` skill, merge queue).
- [ ] Dispatch `.github/workflows/pkg-pr-new.yml` on the landed `main` commit, for the pinned build edge consumes.
- [ ] Edge PR = edge#1640, on its branch:
  - bump the dxos catalog to that build;
  - add the compute-service `@dxos/link` dep;
  - add the e2e tests;
  - revert the link overrides first.

  Get Check and E2E green, then land it.
- [ ] Retitle and re-describe edge#1640 for everything it now carries (`pr-description` skill).
- [ ] Final report:
  - both PR links;
  - the e2e pass output;
  - the Composer evidence;
  - anything left (for example, removing `Source.feed` once nothing uses it).

  Set this project's registry entry to `ended`, or to `paused` if work remains.
