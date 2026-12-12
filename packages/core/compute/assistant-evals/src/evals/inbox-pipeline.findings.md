# Why code mode takes ~40 steps to build an inbox pipeline

Findings from `inbox-pipeline.eval.ts`, run live six times on 2026-12-10.

- **Prompt:** "create a pipeline that would extract orgs, contacts, tasks and summarize emails from my inbox"
- **Space:** the Inbox triage template (`TriageSpace`). It holds nine inbound emails in a mailbox named "Inbox".
- **Engine:** code mode with the effect dialect, as Composer runs it. The model's only tool is `eval`.
- **Skills:** the Pipeline skill is bound. The Skill Manager can enable the others (Inbox, CRM, Script).
- **Model:** `claude-opus-5`, called directly with `DX_ANTHROPIC_API_KEY`.

## The short answer

Every run built a pipeline with all four stages, and every run took far too long to do it.

- A first tested pipeline took **17 to 25 calls (mean 20)**. Of those, about 15 went to reading docs, finding
  types and recovering from guessed APIs. The work itself took 3 or 4 calls.
- The two runs that finished took **38 and 41 calls** (16 and 21 minutes, about $8.50 each).
- The second half of a run is spent on one problem. The Inbox skill's contact recipe saves no contacts from this
  inbox, and its summary recipe then writes no summaries. The agent spends 9 to 12 calls finding out why.

The biggest savings come from two things. First, make the Inbox recipes work on an inbound-only inbox, or say
what their gate did. Second, put the facts the agent looks up in every run (operation DXNs, type fields, how to
make a task list, a recipe for tasks) in the Pipeline skill itself. Tags on docs would save nothing: the agent
always found the right page on its first try.

## Runs

| Run | Eval calls | Failed | Agent turns | Wall clock | Calls to first test | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 34 | 2 | 34 | 10 min | 21 | Timed out at the first eval's 10-minute limit, still debugging contacts |
| 2 | 17 | 1 | 17 | 10 min | 17 | The model stream failed after the first test, so the session ended without a reply |
| 3 | 22 | 3 | 22 | 10 min | 21 | The model stream failed while the agent debugged contacts |
| 4 | 38 | 2 | 38 | 21 min | 18 | Finished. Contacts and orgs 0, summaries 9, tasks 5, a second run creates nothing |
| 5 | 41 | 3 | 42 | 17 min | 19 | Finished. Same result as run 4 |
| 6 | 45 | 2 | 37 | 15 min | 25 | A network error ended the session during the final verification |

"Agent turns" counts the agent's own model calls. When the pipeline is tested, its script calls Haiku too, and
those calls are left out. Run 6 sometimes made two `eval` calls in one turn.

Runs 2, 3 and 6 did not end cleanly. A model stream that fails ends the session with no reply and no error, which
the runner records as a normal finish. The eval now records `endedWithReply` so these runs are visible.

All six runs met every pipeline check. Each had a pipeline over the mailbox's feed, a `Pipeline.run` chain of named
stages, and stages for organizations, contacts, tasks and summaries. Every run that got far enough also tested it.

## Where the calls went

Each call is sorted into one category:

- **Docs:** reading a skill's instructions or a resource.
- **API and types:** `search`, `queryTypes`, and printing a type to see its fields.
- **Data:** looking at the mailbox and messages, counting objects, enabling skills.
- **Trial and error:** a call that failed, and the call that recovered from it.
- **Work:** creating the task list and the pipeline, writing the script, testing it.
- **Debug output:** finding out why a test produced zero contacts or zero summaries, and probing library internals.
- **Verify or reset:** re-running for idempotency, deleting what an earlier test wrote, the final check.

| Category | Run 1 | Run 2 | Run 3 | Run 4 | Run 5 | Run 6 | Mean | Mean, runs 4–5 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Docs | 5 | 4 | 4 | 4 | 4 | 4 | 4.2 | 4.0 |
| API and types | 8 | 6 | 8 | 7 | 6 | 11 | 7.7 | 6.5 |
| Data | 3 | 3 | 2 | 3 | 4 | 4 | 3.2 | 3.5 |
| Trial and error | 2 | 1 | 3 | 2 | 5 | 6 | 3.2 | 3.5 |
| Work | 5 | 3 | 4 | 7 | 6 | 9 | 5.7 | 6.5 |
| Debug output | 10 | 0 | 1 | 12 | 11 | 9 | 7.2 | 11.5 |
| Verify or reset | 1 | 0 | 0 | 3 | 5 | 2 | 1.8 | 4.0 |
| **Total** | **34** | **17** | **22** | **38** | **41** | **45** | **32.8** | **39.5** |

Two things stand out:

- **The first test always comes late.** Before it, a run spent about 15 calls on Docs, API and types, Data, and
  Trial and error, and 3 or 4 on Work.
- **Most of the second half is Debug output.** It follows the first test in every run that got that far.

Most of the wall clock is the model writing the script. The script is a 200–280-line string inside an `eval`
call. Each rewrite takes 2,000 to 6,000 output tokens and 40 to 70 seconds, and the finished runs rewrote it 4 or
5 times. Run 1's first ten minutes held only 34 short calls. Two of its turns alone took 64 and 69 seconds.

## The wasted calls

### The same four reads in every run (Docs, 4 calls)

Every run started the same way:

```ts
const txt = yield* read('org.dxos.skill.pipeline');
const txt = yield* read('org.dxos.skill.pipeline', 'script-format.md');
yield* print(yield* read('org.dxos.skill.inbox', 'contacts'));
yield* print(yield* read('org.dxos.skill.inbox', 'summaries'));
```

The code-mode prompt leaves the instructions out, even for a skill bound before the conversation starts:

> Their instructions are not in this prompt. Before working in a skill's area, read the parts you need

The agent found the right page on its first try every time, so search and tags are not the issue. The reads are
needed only because the text is not in the prompt.

- **What would have avoided them:** put a bound skill's instructions in the prompt, with the resources those
  instructions require (Pipeline's `script-format.md`). The Inbox resources could also be linked from the Pipeline
  skill so they load with it.

### The broken `spec` resource (1 call in runs 1, 2 and 4)

The Pipeline skill lists `Resources (read one with its name): script-format.md, spec`. Reading `spec` always fails:

> `read('org.dxos.skill.pipeline', 'spec')` → `Error: invariant violation: Resolver is not set`

That resource is the plugin's `PLUGIN.mdl`, linked from the registry. The code-mode sandbox cannot resolve that
link.

### Looking up types the agent uses every time (API and types, 6–11 calls)

Every run needed `TaskSet`, `Task`, `Person` and `Organization` with their fields, plus the DXNs of
CreatePipeline, WriteScript and TestPipeline. It got them through a chain of searches:

- Type searches such as `search('taskSet task title status')` returned the Planning skill's `updateTasks`
  operation first. The `TaskSet` type's fields were not in the result (runs 3 to 6).
- Printing the type itself shows nothing useful. In run 2, `print(TaskSet)` printed only
  `{ "@type": "dxn:org.dxos.type.schema:0.1.0", "@meta": { "key": "org.dxos.type.taskSet" } }`. Runs 5 and 6 then
  guessed `Type.toJsonSchema`.
- The fields came only from `queryTypes` with `typenames` (runs 2, 4), or from `Object.keys` on the schema's fields
  (run 5).
- `search('Stage.batch Stage.flatMap pipeline stages sink')` was run in five of six runs. It returns operations
  such as `runPipelineTest`, because the `@dxos/pipeline` API is not indexed. In run 6, guessing at it cost a test:
  `Error: Stream.mapConcat is not a function` came back from TestPipeline.
- `search('extract tasks from email task list taskSet pipeline stage')` found no task recipe, because none exists.
  The Inbox skill has resources for contacts, summaries and drafts, but not for tasks.

- **What would have avoided them:** a short block in the Pipeline skill that names the three operations by DXN with
  their inputs, lists the types a mail pipeline writes with their fields, and says how to make a task list. A
  `tasks` resource beside `contacts` and `summaries`. A type that prints with its fields.

### Guessed APIs (Trial and error, 1–6 calls)

| Error | Runs | What would have avoided it |
| --- | --- | --- |
| `Filter.typename is not a function` | 1, 3, 5 | `api.md` lists it as "Often guessed, and not there", but that is a resource and was never read. One line in the prompt would do. |
| `Type.toJsonSchema is not a function` | 3, 5, 6 | Type printing that shows the fields. |
| `Schema validation failed — milestones: Missing key` | 1, 3, 5 (inside the script), 6 | `Obj.make(TaskSet, { name, tasks: [] })` fails. `TaskSet.make` exists but cannot be reached from `eval`. Default the field, or document the call. |
| `Invalid JSON arguments for tool 'eval'` | 4 | Nothing on our side. The model sent a truncated tool call. |
| `Cannot access 'index' before initialization`, `items.map is not a function` | 5 | Bugs in the agent's own code: a string-patched script, and a guess at what `Feed.query` returns. |

Each error message was clear, and every recovery took exactly one call. The cost is the guess, not the message.

### Zero contacts, then zero summaries (Debug output, 9–12 calls)

This is the largest single waste. The Inbox `contacts` resource says to use `@dxos/extractor-lib`'s gate. A sender
qualifies only when the user has corresponded with them, or when their domain belongs to an organization the space
already has. The user's own address is "the mailbox's name, when that is an email address".

The triage mailbox is named "Inbox", and all nine messages are inbound first contacts. So the recipe, followed
exactly, saves no one. The `summaries` recipe then summarizes only threads that involve a contact, so it writes
nothing either. The first test of every run reported both:

> `"output": "contacts and organizations 0 | summaries 0 | tasks 6"` (run 2)

The agent then had to explain zeros it had no way to inspect:

- Run 4: "The contacts stage produced nothing — the mailbox is named "Inbox", not an email address, so no
  correspondents were derived." It then wrote four throwaway scripts named `Debug contacts`, `Debug api`,
  `Debug gate` and `Debug replies`. Each ran through `runOnce` and printed `shouldExtractContact.toString()` and
  `deriveCorrespondents.toString()` to read the library's source, before it concluded: "The contact gate correctly
  rejects all 9 senders (no replies, no outbound mail, no known orgs — all are first-contact inbound)."
- Run 5 did the same in place. It string-patched the pipeline's own script with debug prints six times (calls
  23–36).
- Run 6 wrote three probe scripts (`Contacts probe`, `Lib probe`, `Gate probe`).
- Run 1 spent its last ten calls here and timed out.

In the end each run that got past this point kept the documented contact rule, which still yields 0 contacts, and
then changed the summary stage to cover every thread, departing from the recipe, so that summaries were written at
all. Runs 1 and 2 did not get that far: run 1 timed out in the probes, and run 2's first test wrote no summaries
before its session ended.

The probes were scripts because the `eval` sandbox cannot import `@dxos/extractor-lib`. The only way to see what
the gate does is to write a script, run it, and print from inside it.

- **What would have avoided them:**
  - The gate could report its reason per sender, for example "not a correspondent", and TestPipeline could show it.
  - The resource could state that a fresh, inbound-only inbox yields no contacts, and that this is expected.
  - The summary recipe should not depend on contacts when the user asks to summarize the inbox.
  - The template's mailbox could carry the user's address (every message is `to: sam@fieldnote.example`), but that
    alone does not open the gate: the nine messages are still first-contact inbound mail, with no replies and no
    known organizations. The fixture needs outbound mail or replies, or the recipe needs a different contact rule.

### Resetting state between tests (Verify or reset, 2–5 calls)

TestPipeline writes real tasks, summaries and contacts. A re-test after a fix is no longer a first run, so the agent
deleted what the last test wrote before trying again. Run 4: "Clean the task list left by the earlier test runs so
the next test measures a first run." Run 4 also found that re-asking the model creates reworded duplicate tasks:
"the rerun created 3 duplicate-but-reworded tasks". That cost three more calls to make task extraction idempotent.

- **What would have avoided them:** a dry-run TestPipeline that rolls back its writes and reports what it would
  create. An idempotency rule for model-derived tasks in the recipe, for example "key each task by its source
  message".

## The four hypotheses

### 1. Tags on docs: not supported

The agent never failed to find a page. All six runs went straight to the same four reads, in the same order, by the
names the skill text gives. Tags or an index would not remove any of those reads. Only putting the text in the
prompt would. **Expected saving: 0 calls.**

### 2. Better search: partly supported

Search was used 3 to 9 times per run, mostly for types. It hurt in three ways:

- Type fields are not in type hits, and operations rank first (`KIND_ORDER` in `search.ts`). So a type query
  returned `updateTasks` before `TaskSet`.
- The script-side libraries (`@dxos/pipeline`, `@dxos/extractor-lib`, `TaskSet` helpers) are not indexed. Searches
  for `Stage.batch` or `buildContactGraph` returned operations or the same Inbox resource again.
- Search cannot answer "how do I extract tasks", because no document covers it.

Better search would save about 2 to 4 calls. Putting the facts in the skill saves those same calls, and more.
**Expected saving: 2–4 calls.**

### 3. Better prompting: supported, and the largest lever

Four prompt gaps cost calls in every run:

- **Bound skills are not inlined.** This is `renderSkillIndex` in `producer.ts`, and costs 2 to 4 calls.
- **The Pipeline skill does not name its operations' DXNs or the types a mail pipeline writes.** Its steps say
  "Call CreatePipeline", but code mode needs `dxn:org.dxos.operation.script.createPipeline` and its input. This
  costs 3 to 6 calls.
- **No task-extraction recipe, and no way to make a task list.** This costs 2 to 4 calls, plus the `milestones`
  failure.
- **The Inbox recipes do not work on this inbox, and do not say so.** This costs 9 to 12 calls.

That is roughly 15 to 25 of a finished run's 40 calls.

### 4. API surface: partly supported

Error messages are good: each was clear and fixed in one call. These parts of the surface cost calls:

- `TaskSet` cannot be created without `milestones: []`, and `TaskSet.make` is not reachable from `eval`.
- A type cannot be inspected. `print(Type)` shows the schema record, and there is no `describe` for a type.
- There are no library stages. The `@dxos/pipeline-email` package ships stages, but the format has the agent
  hand-write about 200 lines for contacts, thread grouping, summaries and tasks, every time.
- The script libraries are invisible from `eval`, which forces probe scripts.

A pipeline builder with ready-made stages (`saveContacts`, `summarizeThreads`, `extractTasks`) would shrink the
script to a few lines. It would also remove most rewrites and most of the wall clock. It is the largest change.
**Expected saving: 3–5 calls from the small items. A builder could save 10 or more calls and most of the time.**

## Causes not on the list

1. **The recipes do not fit the data.** See "Zero contacts, then zero summaries" above. The template, the contact
   gate and the summary gate disagree, and nothing reports it. This is the largest single cost.
2. **Every fix is a full rewrite of a 200-line string.** WriteScript replaces the whole source, so each change costs
   2,000 to 6,000 output tokens and up to a minute. Run 5 worked around it with `src.replace(...)` patches, which
   broke the script once (`Cannot access 'index' before initialization`).
3. **Tests have side effects.** They cost 2 to 5 reset calls per finished run.
4. **Failed model streams end sessions silently.** Three of six sessions ended this way: runs 2 and 3 with
   `Invalid output: Failed to decode response`, run 6 with `TransportError`. Runs 2 and 3 ran in parallel and
   failed at the same moment, so a network fault is likely. The runner records no reply as a
   finish. This makes the step count harder to measure, and in the app it would look like the agent stopped.
5. **The eval transcript is cut off.** The telemetry caps the prompt size, so the per-call transcript drops tool
   results after about 12 calls ("The prompt was over the telemetry's size cap and arrived cut off"). The eval
   writes its own trajectory from the trace feed to `.artifacts/trajectories/`.

## Recommended fixes, ranked

Savings are per finished run (about 40 calls today). They overlap, so they do not simply add up.

| # | Fix | Calls saved | Effort | Evidence | Files |
| --- | --- | --- | --- | --- | --- |
| 1 | Make the Inbox recipes work on an inbound-only inbox, and make the gate say why it rejected a sender. Summarize threads whether or not a contact is in them when the user asks for summaries. Name the template mailbox `sam@fieldnote.example`. | 9–12 | Low to medium | Debug output averaged 11.5 calls in runs 4–5. Every first test reported `contacts 0, summaries 0`. | `packages/plugins/plugin-inbox/src/skills/resources/contacts.ts`, `.../summaries.ts`; `@dxos/extractor-lib` (`deriveCorrespondents`, `buildContactGraph`); `packages/plugins/plugin-debug/src/samples/triage/TriageSpace.ts` |
| 2 | Add a reference block to the Pipeline skill: the DXNs and inputs of CreatePipeline, WriteScript, TestPipeline and RunOnce; the fields of Mailbox, Message, Person, Organization, Task and TaskSet; how to make a task list. Add an Inbox `tasks` resource with an idempotent extraction stage. | 5–8 | Low | 6–11 API and types calls per run; the `milestones` failure in 4 of 6 runs; every run searched for a task recipe. | `packages/plugins/plugin-script/src/skills/PipelineSkill.ts`, `.../functions/definitions.ts` (`SCRIPT_FORMAT`); `packages/plugins/plugin-inbox/src/skills/InboxSkill.ts` and a new `resources/tasks.ts` |
| 3 | Put a bound skill's instructions, and the resources they require, in the code-mode prompt. Fix or drop the unreadable `spec` resource. | 3–5 | Low | Four identical reads in all six runs; `Resolver is not set` in 3 of 6 runs. | `packages/core/compute/agent-code-mode/src/producer.ts` (`renderSkillIndex`); `packages/core/compute/compute/src/types/Skill.ts` (registry resources) |
| 4 | Make types inspectable. `print(Type)` should show the fields, and search should return a type's fields and rank it first for type-like words. Index the script libraries' exports. Say in the prompt, not only in `api.md`, that `Filter.typename` does not exist. Default `TaskSet.milestones`. | 3–5 | Medium | `Type.toJsonSchema` guessed in 3 runs; `Filter.typename` in 3; `print(TaskSet)` showed only the schema record. | `packages/core/compute/agent-code-mode/src/printer.ts`, `.../skill/CodeModeSkill.ts`, `.../skill/api.ts`; `packages/core/compute/assistant-toolkit/src/skills/skill-manager/operations/search.ts`; the `TaskSet` schema in `@dxos/types` |
| 5 | Add a dry-run mode to TestPipeline that rolls back writes and reports per-stage counts and gate reasons. Let WriteScript apply edits rather than replacing the whole source. | 2–5, and 3–5 minutes of wall clock | Medium | 2–5 reset calls per finished run; 4–5 full rewrites of 40–70 s each. | `packages/plugins/plugin-script/src/skills/functions/test-pipeline.ts`, `.../write.ts`, `.../definitions.ts`, `packages/plugins/plugin-script/src/runtime/run-once.ts` |
| 6 | Strategic: a pipeline builder with library stages from `@dxos/pipeline-email` (save contacts, summarize threads, extract tasks), so a mail pipeline is a list of stages and not 200 lines. | 10 or more | High | Every finished run hand-wrote the same ~200-line script and rewrote it 4–5 times. | `packages/core/compute/pipeline-email`, `packages/plugins/plugin-script/src/skills/functions/` |
| 7 | Reliability: retry a turn whose model stream fails, and fail the session loudly if it cannot. | 0 calls; ends silent failures (3 of 6 sessions) | Low to medium | `Failed to decode response` and `TransportError` in runs 2, 3 and 6. | `packages/core/compute/agent-code-mode/src/producer.ts`, `packages/core/compute/assistant/src/request/AiRequest.ts` |

Fixes 1 to 3 are mostly text, and together they should bring a finished run from about 40 calls to about 15 to 20.
Getting below that needs fix 6.

## After the fixes

Fixes 1 to 5 landed, and a sixth fix followed from a user's report:

1. The inbox recipes work on an inbound-only inbox, and the gate says why it rejected a sender.
2. The Pipeline skill carries a reference, and the Inbox skill gains a `tasks` resource.
3. Bound skills' instructions are in the prompt, and the `spec` resource is fixed.
4. Types print with their fields, and search ranks a named type first.
5. WriteScript takes `edits`. TestPipeline's dry run is not done: ECHO cannot roll back feed appends.
6. Per-item work reads through `Source.feed`. `@dxos/pipeline-email`'s `InboxStage` provides contacts,
   summaries and tasks, and an `inbox-digest` example uses it. TestPipeline takes `fromStart`.

The user's pipeline read the whole mailbox with `Feed.query` on every run. It called the model on every message
and deduplicated only afterwards. On local EDGE, that came to about 550 Haiku calls in 9 minutes.

**One run is measured, after fixes 1 to 5.** The three runs planned after fix 6 could not reach the model.
Node's `fetch` to `api.anthropic.com` failed with `EADDRNOTAVAIL`. Two local EDGE `workerd` processes (from the
edge checkout's router service) held about 32,000 open TCP connections, which used up the host's ephemeral ports.
Those processes belong to another session, so they were left running. Re-run the eval once they are gone.

| Category | Before, runs 4–5 | Before, all six runs | After fixes 1–5 (one run) |
| --- | --- | --- | --- |
| Docs | 4.0 | 4.2 | 4 |
| API and types | 6.5 | 7.7 | 1 |
| Data | 3.5 | 3.2 | 3 |
| Trial and error | 3.5 | 3.2 | 1 |
| Work | 6.5 | 5.7 | 3 |
| Debug output | 11.5 | 7.2 | 0 |
| Verify or reset | 4.0 | 1.8 | 2 |
| **Total eval calls** | **39.5** | **32.8** | **14** |
| Calls to first test | 18.5 | 20 | 11 |
| Wall clock | 17–21 min | 10–21 min | 2 min |
| Script reads through `Source.feed` | no (every run) | no (every run) | no |
| Model calls per run of the script | 1–2 per message in the whole feed, every run | same | 2 per new message, plus 1 per older email with no task, every run |

The run after fixes 1 to 5 finished cleanly, with a summary reply. It met every pipeline check: 9 messages, 0
contacts with the reasons reported (7 not a correspondent, 2 automated), 7 summaries, and 7 tasks. A second test
created nothing. Its only failed test was a script that threw on load. It used an output schema of
`Schema.Record({ key, value })`, and one `edits` call fixed it.

Its script still read the whole feed with `Feed.query` and asked the model again about every email in which it had
found no task. That run came before fix 6, which is the change that teaches `Source.feed` and `InboxStage`. The
`inbox-digest` example built from them calls the model at most twice per new message (once for the summary and
once for tasks), and calls it for no earlier message. Its test in `ModuleRunner.test.ts` checks this by counting
model calls over two runs.

## Running it

```bash
# The eval reads DX_ANTHROPIC_API_KEY from the environment, not .secrets/anthropic.env: export it first.
moon run assistant-evals:evals -- src/evals/inbox-pipeline.eval.ts
```

A run takes 15 to 25 minutes and costs about $8.50. The `eval-calls`, `agent-turns` and `trajectory-recorded`
scores carry the figures in their metadata. Each run's full trajectory (code, result or error, and the text
between calls) is written to `.artifacts/trajectories/<timestamp>.json`.
