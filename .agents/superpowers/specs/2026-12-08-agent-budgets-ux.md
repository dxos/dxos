# Agent budgets: cost on tool rows, a budget strip, budgets on tasks

Status: prototype (PR #14776). The metering broker and the ledger that reads its records are built: a code-mode
agent's broker calls write priced `Trace.ServiceCall` events, and the aspects read them from the space's trace feed.
Enforcement at the limit and per-task attribution are not built yet.

Agents in code mode reach paid services through the `ServiceBroker` (APIs.guru, MCP, Apify, the Cloudflare video
generators priced per second). Nothing in Composer shows what a turn spent or how much it may spend. This design adds
three views of one thing — spend against a budget — and keeps all of it out of the types and components it decorates.

## Decisions

1. **Cost comes from the broker as trace events.** A metering broker (`Budget.meter`) writes one durable
   `Trace.ServiceCall` per call to a listed service that answers — service, method, `toolCallId`, the session as
   `subject`, `costUsd`, start and end — the way `AiMetering.metered` writes `Trace.ModelCall` per model call. A cost
   the provider states while it answers (`Budget.reportCost`; Apify reads it from the actor's latest run's
   `usageTotalUsd`) wins. Otherwise the price (`Budget.priceOf`) is
   the result's own cost where the call reports one (a VideoGenerator clip's `cost`, `costUsd`, `usageTotalUsd`), else
   the listing's price times the units used: `pricePerSecond` × seconds, an Apify actor's start fee plus its per-result
   price × items, or a flat per-call price. `Budget.fromTrace` turns those events into `Budget.CostRecord`s, attributed
   at write time to the session (and, once built, to the tasks it was working on).
2. **A budget is an ECHO annotation, not a field.** `Budget.BudgetAnnotation` (`org.dxos.annotation.budget`,
   `{ limitUsd, policy? }`) sits in the object's meta. Task, `Agent.Session`, Routine and every other type stay
   unchanged.
3. **Spend is derived, never stored.** `Budget.spent(records, subject)` sums the records whose `subject` is the object
   or whose `tasks` include it. A task's budget therefore covers every session and process that worked on it.
4. **The UX is an aspect too.** Hosts render empty surface slots — `AppSurface.PromptAspect`, `ItemAspect` and
   `ToolCallAspect` — and `plugin-budget` fills them. plugin-assistant, plugin-tasks, react-ui-assistant and
   react-ui-task know a slot exists, not that budgets do.
5. **The limit is a policy, defaulting to ask.** `warn` lets the call run and flags it; `ask` pauses the run for a
   person; `block` fails the call, which is the right default for unattended routines. The strip turns warning at 80%
   and error past 100%.

## Where cost comes from, and how it reaches the UI

```
ServiceBroker (metered) ──Trace.ServiceCall──▶ trace feed ──Budget.fromTrace──▶ CostRecord[]
                                                                    │
                          BudgetCapabilities.CostLedger (atom) ◀────┘
                                   │
          ┌────────────────────────┼─────────────────────────┐
   ToolCallCost (by toolCallId)  PromptBudget (session)   TaskBudget (task)
```

- The process manager meters the broker of every process that declares one (`Budget.meter` in
  `ProcessManager.#brokerService`), with the process's tool call and the session from its `Process.SessionAnnotation`,
  and writes to that process's trace. The eval tool spawns each `eval` call's script process with its `toolCallId`,
  and stamps it (`Trace.CurrentToolCall`) on every operation the code invokes, so a clip that `generateClip` makes
  in its own process is billed to the call too; a child process runs for its parent's tool call. In-process and
  worker sandboxes both reach services through the script process's broker (the worker's `Sandbox.serviceCall`
  resolves on the host). No change to `ContentBlock.ToolResult` is needed.
- `BudgetCapabilities.CostLedger` maps a space's database to an atom of its cost records. The plugin contributes
  `traceLedger`: one shared atom per database over the newest 5,000 messages of every trace feed in the space, mapped
  through `Budget.fromTrace`. A record older than that window drops out of a session's spend.
- A run of several calls sums its calls' cost in its header through a fourth slot, `AppSurface.ToolRunAspect`, which
  `ToolWidget` renders for a run of more than one call and `plugin-budget` fills with the same `CostBadge`.
- The broker reads the same model before it dispatches: `Budget.admit(budget, spent, quote)` returns `allow` or the
  policy to apply.

For stories, `plugin-budget/testing` has `MockServices`: priced listings
built with `ServiceRegistry.listing` (video per second, a scraper and a search per call, a free database), a `price`
that reads their `pricing` metadata, and `call(name, …)`, which returns the cost record a metering broker would write.

## Data model

### Options weighed for attaching a budget

| Option                                              | Per object | Reactive                 | Any type        | Queryable                                   | Verdict                                                                     |
| --------------------------------------------------- | ---------- | ------------------------ | --------------- | ------------------------------------------- | --------------------------------------------------------------------------- |
| A `budget` field on Task and Session                | yes        | yes                      | no, per type    | yes                                         | Rejected: changes every type it touches, and needs a migration on each.     |
| Meta `keys` / `tags`                                | yes        | yes                      | yes             | tags only                                   | Rejected: keys are foreign ids and tags are strings; neither holds a limit. |
| A `Budget` object linked by a relation              | yes        | via a query              | objects only    | yes                                         | Rejected: two objects per budget, and a delete must cascade by hand.        |
| **Annotation in meta (`Annotation.make`)**          | yes        | `Annotation.atom`        | every entity    | `Filter.annotation(Budget.BudgetAnnotation)` | **Chosen.**                                                                 |

The annotation is deleted with its subject, fires only when the budget changes, and needs no schema version. It is not
`keyed`: a budget is one value, and two peers that set it at once should converge on one of them, not a merge of both.

### `@dxos/compute/Budget`

- `Budget { limitUsd: number ≥ 0; policy?: 'warn' | 'ask' | 'block' }`, stored under `BudgetAnnotation`.
- `get(obj)`, `set(obj, budget | undefined)`, `atom(obj)`, `filter()` — the strip, the task row and a process view all
  read through these.
- `CostRecord { service, method, costUsd, toolCallId?, subject?, tasks?, timestamp }`, `fromTrace(events, attribution)`.
- `lines(records)` groups by service and method; `forToolCall`, `forSubject`, `spent`, `total`.
- `status(budget, spent)` → `{ level: 'unbudgeted' | 'ok' | 'warning' | 'exceeded', ratio, … }`; `admit(budget, spent, quote)`.

### Roll-up

A record carries the URIs of the tasks its run was working on when the call was made (`Agent.Session.tasks`, or the
task whose `delegate` names the run). Attributing at write time means a task later removed from a session keeps the
spend it caused. A running `Process` is not an ECHO object, so it has no budget of its own: it spends against the
session or routine that started it, and through that against the tasks.

## UI pieces

| Piece          | Slot              | Host                                                | Shows                                                                    |
| -------------- | ----------------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| `CostBadge`    | `ToolCallAspect`  | `ToolWidget` rows (via plugin-assistant's registry) | Total USD; a tooltip lists service, method, calls and cost.              |
| `BudgetStrip`  | `PromptAspect`    | `ChatPrompt`, above the editor                      | Spent of limit, a bar (warning ≥ 80%, error > 100%); opens the editor.   |
| `BudgetChip`   | `ItemAspect`      | `TaskList` rows' second line (`renderAspect`)       | Spent / limit with a small bar; opens the editor.                        |
| `BudgetEditor` | —                 | Popover from the strip and the chip                 | Limit in USD and the policy; save or remove.                             |

- **Free calls show nothing.** Most calls are free (database reads, local operations); a `$0` on each row would bury the
  ones that cost.
- A task with neither a budget nor spend shows no chip, so its row keeps one line.
- The strip shows on every conversation, with "No budget · Set budget" until one is set: it is where a budget is set.
- `plugin-budget` is its own labs plugin rather than part of plugin-assistant or plugin-tasks. The aspect spans both,
  and either may be absent; a plugin of its own is the unit that can be switched off. The data model sits in
  `@dxos/compute` because the broker, which enforces it, lives there.

## At the limit

| Policy  | Before a priced call that would cross the limit                                                       |
| ------- | ----------------------------------------------------------------------------------------------------- |
| `warn`  | The call runs; the strip and the row turn warning.                                                    |
| `ask`   | The run pauses on a `Request` block (allow once, raise the budget, stop). Default for conversations.  |
| `block` | The call fails with a budget error the agent reads. Default for routines, which have nobody to ask.   |

The quote is the listing's price times the request (a 30-second clip at $0.12/s quotes $3.60). A call without a quote is
admitted and charged afterwards. Enforcement is not built in this prototype; `Budget.admit` is the check it will call.

## Open questions

1. Should a task's budget also cap each session working on it, or only their sum?
2. Do model tokens (`Trace.ModelCall` priced by `AiMetering`) count against the same budget, or only service calls?
3. The ledger is a per-space query over the newest trace messages. Does a long-lived session need an index the edge
   maintains, so spend older than the window still counts?
4. Should a budget reset (per month, per run), or is it always a lifetime cap?
5. Which currency, when a registry prices in credits rather than USD?
6. Should `ItemAspect` show budgets on objects other than tasks (projects, routines) in the same row shape?
