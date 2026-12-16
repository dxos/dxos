# @dxos/agent-code-mode

Code mode for agent turns. The model carries one tool, `eval`, and does its work by writing a
program against the workspace instead of calling one tool per action. Only what the program prints
comes back to it, or the value it returns when it prints nothing.

[`SPEC.mdl`](./SPEC.mdl) is the specification: the sandboxes, the channel between a sandbox and its host, what each
built-in depends on, and who decided what. [`docs/DESIGN.md`](./docs/DESIGN.md) explains the EDGE isolate.

## Where it runs

- **Composer**: an opt-in turn engine for chats and agents; `Settings.codeMode` turns it on
  (plugin-assistant `F-5.4`, `F-5.5`, decision `D-32`). The app supplies the engine: the Effect
  dialect, with the code in a Web Worker on its own ECHO client (`composer-app/src/plugin-defs.tsx`).
  Without the chunk or a client it falls back to tool calling, never to running code in the page.
- **`dx eval`**: runs one program in either dialect, as a script process on a worker thread
  (`evaluate`, the call the `eval` tool makes). `dx eval --instructions` prints the API
  reference with the profile's types and operations listed, which an agent looks up through the
  Skill Manager instead.
- **`dx mcp serve --code-mode`**: `runScript` runs the Effect dialect through the same `evaluate`, on the same
  worker-thread sandbox, with each operation behind the MCP skill gate.
- **`assistant-evals`**: `code-mode.eval.ts` runs the same tasks with tool calling and both dialects.

## One turn

[`makeCodeModeTurnProducer`](./src/producer.ts) stands in for the tool-calling producer of an agent
process; the process's queue, alarms and hydration are unchanged. Before every model call it:

1. Re-reads the conversation's skills (one enabled mid-request shows up here) and connects the
   conversation's MCP servers.
2. Turns their tools into the operation list (`projectOperations`): each operation's name,
   description and input schema, the `Operation` definition behind it (none for an MCP tool), and a
   function that runs it through the same handlers as a tool call. The Skill Manager's lookups
   join them.
3. Builds the system prompt: the dialect's API, the Skill Manager's lookups, the enabled skills, the
   conversation's MCP tools, and its objects and instructions. The plain dialect states each enabled
   skill with its instructions and operations; the Effect dialect states its own Code mode skill, names
   each enabled skill, and has the code read their instructions with `read` and find operations with
   `search`. No other skill, operation or type is listed.
4. Calls the model. A text answer ends the request; an `eval` call runs in the sandbox and the loop
   repeats, until `maxTurns` when it is set (it is not by default). Past it, the model gets calls without
   tools to write its answer.

## The `eval` tool

- **Input** is a short `title` (what the program does, in the user's terms) and `code`; the
  **result** is what the code printed, or the value it returned when it printed nothing, cut at
  8,000 characters (`maxOutput`). `console.log`, `info`, `warn`, `error`, `debug` and `dir` print their values into the same output, in every sandbox. In the Effect dialect
  they print a value as it is: only `yield* print` adds an object's relation hints. A program that
  printed and returned nothing is told it ran, so the model does not run it again to see what
  happened.
- **A throw** fails the call with what was printed before it and a short error (long serialized
  values cut, a hint for common mistakes), so the model reads it and writes different code.
- **`print(obj)`** shows an object as a card: type, id, label and fields, references as
  `→ type id "label"`. A card can also count the object's relations, children and referrers, with
  the code that fetches each (`print` in the Effect dialect, `describe` in the plain one).
- **In the chat**, each `eval` call is labelled with its title, or after the operations its code
  names when it has none (a call recorded before titles), and its result records which operations
  ran (`ToolResult.invocations`: keys and failures, not outputs).
  `ensureReplySent` reads that record to see a reply sent from code. The model never sees it.

## Dialects

A producer writes the Effect dialect unless it is given one, or its sandbox names another in
`Sandbox.defaultDialect`: `WorkerdSandbox` does, with plain, since its isolate holds no database.

### Plain ([`dialect-plain.ts`](./src/dialect-plain.ts))

The body of an async function, over a small facade: `query`, `make`, `add`, `update`, `remove`,
`ref`, `flush`, `relations`, `children`, `referrers`, `describe`, `print`. `describe` also takes
an object's id or an operation's output — an object's JSON, or a record wrapping one such as
`{ object }` — and describes the stored object with that id. Every operation and MCP
tool is a function on `ops`: `await ops['name'](input)`, by the `tool` name `queryOperations`
gives. Every binding takes and returns plain data, which is what lets a sandbox with no database run
it.

### Effect ([`dialect-effect.ts`](./src/dialect-effect.ts))

The body of an `Effect.gen`, written against the real modules: `Database`, `Filter`, `Query`, `Obj`,
`Ref`, `Relation`, `Type`, `Operation` and `Effect`, plus `print`. An operation is resolved by its key
and invoked as any DXOS code does:

```js
const Score = yield* Database.resolve('dxn:com.example.operation.score');
const score = yield* Operation.invoke(Score, { title: 'Write the docs' });
```

MCP tools are `yield* Tools['name'](input)`. Inputs are given in TypeScript-like form, such as
`{ task: Ref<com.example.type.task> }`. The API reference is the Code mode skill
([`src/skill`](./src/skill), key `org.dxos.skill.codeMode`), stated in every turn; its longer reference
is the skill's resources, which the code reads on demand with `yield* read(skill, resource)`.
`yield* search(words)` finds the passage it needs. Both are built-ins that run in the sandbox, not operations:
`search` makes one ECHO full-text query per word over the space and a registry there, follows each skill's
`resources` to name the skill and resource a passage came from, and adds operations with their input and
types. A worker asks its host for what the registry publishes once per evaluation, on the first lookup
(`Registry.list`). A lookup that fails fails the program with the cause; it never reads as "no results". Composer and `dx eval` use this dialect.

## Sandboxes

| Sandbox                                 | Where the code runs                                                                                                                                                                                                                                                        | Contained?                                                                                                              |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `Sandbox.inProcess` (the default)       | The host's own thread.                                                                                                                                                                                                                                                     | No. A timeout abandons the code, which keeps running; a synchronous loop blocks the thread, so the timeout never fires. |
| `WorkerSandbox`, `WorkerSandboxBrowser` | A Node worker thread or a Web Worker, on its own ECHO client; operations run back on the host.                                                                                                                                                                             | Bounded, not contained: a timeout kills the worker, which has the host's rights.                                        |
| `WorkerdSandbox` | A Cloudflare Worker Loader isolate with no network, calling back over Workers RPC into the invocation that started it, so it also runs inside a Durable Object. It runs the plain dialect: each call is made on the host, objects cross as snapshots, and `ref(obj)` crosses as a marker the host turns into a reference. | Yes: the only security boundary here. |

## What the model is told: the enabled skills and the Skill Manager

Code mode states the skills enabled in the conversation and the Skill Manager's lookups
(`@dxos/assistant-toolkit`'s `SkillManagerSkill.makeForCodeMode()`). The plain dialect states each
enabled skill with its instructions and its operations' inputs. The Effect dialect states the
instructions of the enabled skills, in order, while they fit a budget of 24,000 characters; it names
the rest and gives the code that reads their instructions (`yield* read('<key>')`), which the model
runs on demand, so a conversation with many skills enabled does not carry them all. Nothing else that is available is stated: no other skill, no other
operation, no types.
Listing every skill, operation and type, each operation as a tool, is what tool calling does, which
runs when code mode is off (the default; `Settings.codeMode` turns it on); there the Skill
Manager lists every skill in its instructions.

The lookups are `querySkills`, `queryOperations`, `queryTypes`, `enableSkills`, `askToEnablePlugin`, `createSkill` and
`updateSkill`. The Skill
Manager's MCP connection operations are not among them: a conversation gets those only by binding
the Skill Manager, as under tool calling, so an agent cannot add or turn on an MCP server it was not
given. A bound Skill Manager is stated in its code-mode form, since its own instructions list every
skill, and its operations stay callable.

The model looks the rest up from code, a level of detail at a time:

| Operation         | Listing (light rows)                                                                                 | Lookup by key (detail for just those)                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `querySkills`     | Every skill, saying whether it is enabled here and whether an agent may enable it; `query` narrows.  | `keys`: the skill's instructions and its operations.                           |
| `queryOperations` | `query` searches the operations of the skills it can use by what they do; `skill` lists one skill's. | `keys`: each operation's full description and input, refs as `Ref<typename>`.  |
| `queryTypes`      | Every type's typename, DXN and kind; `query` searches type and field names.                          | `typenames`: their fields, every variant of a union spelled out.               |
| `enableSkills`    |                                                                                                      | Enables skills an agent may enable; see below for when their operations resolve. |
| `askToEnablePlugin` |                                                                                                    | For a plugin `search` lists as installed but not enabled: returns the `plugin-prompt` the model puts in its reply. The user's click enables the plugin; the agent never does. |
| `createSkill` | | Creates a skill in the space from markdown instructions (e.g. the user's preferences) and enables it here. |
| `updateSkill` | | Appends to (`append`) or replaces (`instructions`) a space skill's instructions. |

A typical request uses the enabled skills directly. One that needs more: `queryOperations({ query })`
to find an operation, `queryOperations({ keys })` for its input, `enableSkills` if its skill is not
enabled, then the call.

- The model can call the Skill Manager's lookups, the enabled skills' operations and the
  conversation's MCP tools, and no other operation: `ops` and `Database.resolve` resolve no other.
  That limits which operations code can run, not what it can reach: it reads and writes the
  workspace's database directly.
- In the Effect dialect, an operation of a skill the program has just enabled resolves in that same
  program: `Database.resolve` misses it (or finds only its stored record), re-reads the
  conversation's skills and finds it there. A worker sandbox asks the host over
  `Sandbox.lookupOperation`. The plain dialect's `ops` is fixed when the call begins, so its
  operations arrive with the next call. Either way the skill's instructions are stated from the next
  model call.
- The conversation's MCP tools are stated in the prompt, since no skill names them.
- These are ordinary operations answered by the host's handlers, the same ones tool calling uses,
  so every host that runs code mode must register the Skill Manager's handlers.
- The prompt grows with the enabled skills only, not with every skill or type: when everything was
  listed it was about 134k characters in this package's recorded scenarios.
- A result stays inside the program until the code prints it, so the code picks the part it needs.
  `print` shows at most 10 items of an array and 200 characters of a string inside an object, and
  the call's output stops at `maxOutput`.
- The type and input labels come from `@dxos/assistant/Describe`, which code mode and the Skill
  Manager share. A list of every type (`dx eval --instructions`) names a union of more than four tagged variants by its tags.

Limits: a lookup has no `limit` and returns every match; skill descriptions are not shortened; and
a type whose fields hold schemas (such as `org.dxos.type.function`) describes them at tens of
thousands of characters.

## Code map

| File                                                   | Holds                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `producer.ts`                                          | The turn loop and `projectOperations`.                                                            |
| `eval-tool.ts`                                         | The `eval` tool: running code, the output cap, error text, call labels, recording.                |
| `Dialect.ts`, `dialect-plain.ts`, `dialect-effect.ts`  | Each dialect's bindings and prompt.                                                               |
| `describe.ts`, `format.ts`                             | Object cards and printing.                                                                        |
| `Sandbox.ts`, `WorkerSandbox*.ts`, `WorkerdSandbox.ts` | Where code runs.                                                                                  |
| `SandboxDocumentation.ts` | What `search` and `read` run against, in the host and in a worker. |
| `skill/`                                               | The Code mode skill: the Effect dialect's API reference and its resources.                        |
| `@dxos/assistant-toolkit` `skill-manager/`             | The Skill Manager: its lookups (`operations/catalog.ts`, `query-*.ts`) and both instruction sets. |
| `@dxos/assistant` `describe/Describe.ts`               | Type and input labels.                                                                            |

## Tests

`code-mode.test.ts` drives real agent turns from recorded model responses under `.store/`:
`DX_RUN_MODEL_FIXTURE_TESTS=1` replays them, and `DX_UPDATE_MODEL_FIXTURES=1` with
`DX_ANTHROPIC_API_KEY` re-records a whole file. `producer.test.ts` and `describe.test.ts` drive turns
with a scripted model, and the other tests need no model. The Skill Manager's lookups are
tested in `@dxos/assistant-toolkit` (`skill-manager/lookup.test.ts`).
