//
// Copyright 2025 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { ConfigService } from '@dxos/config';
import { Database, DXN, Hypergraph, Obj, Ref } from '@dxos/echo';
import { EdgeHttpClientService } from '@dxos/edge-client';
import { Identity } from '@dxos/halo';
import { trim } from '@dxos/util';

import { FILE_FOLLOW_UPS } from '../examples/index.ts';

const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({
  description: 'The ID of the function.',
});

const FunctionId = Schema.String.annotate({
  description: 'The ID of the function. Can be passed as the function parameter to other operations.',
});

const FUNCTION_FORMAT = trim`
  IMPORTANT: Every function MUST follow this exact pattern — define an Operation, then export default the handler:

  \`\`\`typescript
  import * as Effect from 'effect/Effect';
  import * as Schema from 'effect/Schema';

  import * as Operation from '@dxos/compute/Operation';
  import { DXN } from '@dxos/echo';

  const MyFunction = Operation.make({
    meta: {
      key: DXN.make('com.example.operation.example.myFunction'),
      name: 'My Function',
    },
    input: Schema.Struct({
      city: Schema.String.annotate({ description: 'City name' }),
    }),
    output: Schema.Any,
  });

  export default MyFunction.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ city }) {
        const res = yield* Effect.promise(() =>
          fetch(\`https://wttr.in/\${city}?format=j1\`)
        );
        const data = yield* Effect.promise(() => res.json());
        return data;
      }),
    ),
  );
  \`\`\`

  Key rules:
  - The file MUST have a single \`export default\` of Operation.pipe(Operation.withHandler(...)).
  - Use \`Effect.fn(function* (...) { ... })\` for the handler body.
  - Wrap async calls with \`yield* Effect.promise(() => ...)\`.
  - Do NOT use top-level await; do NOT export named functions; do NOT use module.exports.
  - Import a type or operation stored in the space by DXN with an import attribute, resolved when the function deploys:
    \`import Contact from 'dxn:<typename>' with { type: 'dx-type' };\` or
    \`import AddNumbers from 'dxn:<operation key>' with { type: 'dx-operation' };\`.
`;

const AVAILABLE_PACKAGES = trim`
  Scripts run in an Edge runtime (Cloudflare Workers) with the following pre-bundled packages:

  DXOS SDK:
  - \`@dxos/echo\` — Reactive local-first database: query, filter, and mutate ECHO objects in spaces.
  - \`@dxos/compute\` — Define and handle typed operations with input/output schemas (\`@dxos/compute/Operation\`).
  - \`@dxos/ai\` — AI/LLM integration via AiService (access models like Claude, GPT).
  - \`@dxos/pipeline\` — Stream items through named stages.
  - \`@dxos/schema\` — Schema utilities and built-in DXOS types.
  - \`@dxos/types\` — DXOS type definitions.
  - \`@dxos/util\` — General utility functions.
  - \`@dxos/log\` — Structured logging.

  Effect-TS (functional programming toolkit):
  - \`effect\` — Core effect system with sub-modules: Effect, Schema, Stream, Schedule, Array, Record, Option, Result, Match, etc.
  - \`effect/http\` — HTTP client (\`effect/http/HttpClient\`, \`effect/http/FetchHttpClient\`) for making typed API requests.

  Data format parsing & querying:
  - \`jsonata\` — Powerful query and transformation expressions for JSON data (filter, sort, group, aggregate, reshape).
  - \`yaml\` — Parse and stringify YAML documents.
  - \`fast-xml-parser\` — Fast XML parser and builder; convert between XML and JSON.
  - \`papaparse\` — CSV parsing and serialization; stream large files, auto-detect delimiters.

  Text & markup processing:
  - \`turndown\` — HTML to Markdown converter (useful for feeding web content to LLMs).

  HTML/DOM parsing:
  - \`linkedom\` — Lightweight DOM parser for worker environments; parse and query HTML documents.

  Data processing & utilities:
  - \`date-fns\` — Comprehensive date utility library: parsing, formatting, comparison, arithmetic, time zones.

  Other:
  - \`@automerge/automerge\` — CRDT library for conflict-free collaborative data structures.
  - \`chess.js\` — Chess game logic, move generation, and validation.
`;

/**
 * How a script that runs in Composer is written. Kept beside the operations that write and run it, since this text is
 * what the model codes against. WriteScript's description and the Pipeline skill's `script-format.md` resource are
 * both this one text.
 */
export const SCRIPT_FORMAT = [
  trim`
  A script is a TypeScript module that defines one operation and \`export default\`s it with its handler.
  It runs in Composer, in the user's own space, when the user clicks "Run once" (or when you call RunScript).

  \`\`\`typescript
  import * as Effect from 'effect/Effect';
  import * as Schema from 'effect/Schema';
  import * as Operation from '@dxos/compute/Operation';
  import { DXN, Database, Filter, Obj, Query, Type } from '@dxos/echo';

  const CountTasks = Operation.make({
    meta: { key: DXN.make('com.example.operation.countTasks'), name: 'Count tasks' },
    input: Schema.Struct({}),
    output: Schema.Struct({ count: Schema.Number }),
    services: [Database.Service],
  });

  export default CountTasks.pipe(
    Operation.withHandler(() =>
      Effect.gen(function* () {
        const tasks = yield* Database.query(Filter.type(DXN.make('org.dxos.type.task'))).run;
        console.log('found', tasks.length);
        return { count: tasks.length };
      }),
    ),
  );
  \`\`\`

  A script over a feed (a mailbox's messages, a channel's posts) runs again and again, by hand or from a routine on
  each new item. Unless the user asks for something else, write it in this shape:
  1. Read only the new items. Declare the operation's input as
     \`Source.Input.mapFields((fields) => ({ ...fields, cursor: Schema.optional(Ref.Ref(Cursor.Cursor)) }))\`
     (\`Source\` from @dxos/pipeline, \`Cursor\` from @dxos/link), and list \`Cursor.Cursor\` in the operation's \`types\`. The handler's \`cursor\` input is this pipeline's own position, which
     the routine passes to every run; the routine's trigger only decides when the script runs, not what it reads.
     Load it (\`const position = cursor ? yield* Database.load(cursor) : undefined\`) and query the items past it, in
     feed order: \`Filter.feedCursor({ begin: Feed.Cursor.make(position.max) })\` when \`position?.max\` is set, else
     \`Filter.feedCursor()\`, combined with the type filter in \`Feed.query(feed, Query.select(Filter.and(range, filter))).run\`.
     A run by hand has no cursor: it reads the whole feed and advances nothing.
     Per-item work (a contact, a task, a summary, any model call) MUST read past the Cursor this way. Read the whole
     feed with \`Feed.query(feed, filter).run\` only to recompute an aggregate that each run rewrites (a count in a
     sheet; it still advances the Cursor to the last item it read, after the write), or for context a stage looks up without a model call (who the user corresponds with, a thread's earlier
     messages).
  2. Process the items with a pipeline: \`Stream.fromIterable(items)\` through \`Stage.filter\` / \`Stage.map\` stages,
     then \`Stream.grouped(PAGE)\`, drained by \`Pipeline.run({ name, sink })\`, rather than a hand-written loop. The sink
     takes a page: it advances the position past the page's last item with
     \`Cursor.advance(position, Feed.getCursor(page[page.length - 1]))\`, after the page's work is saved, so a run that
     fails keeps the pages it finished. On failure record it with \`Cursor.recordError(position, message)\` in
     \`Effect.onError\`; after the stream, advance once more to the last item read, since a stage may have dropped it.
     Never loop over the whole feed, and never read past a Cursor without advancing it.
  3. Make a second run give the same result: replace what the last run wrote, or skip what it already did (a task
     already filed). Replace a sheet's table with one \`setRange\` call that also writes \`''\` over the rows the last run
     wrote and this one does not; clearing in a separate call first shows the sheet empty in between.
  A good pipeline:
  - has one named stage per step, and writes only in the sink or in a stage that ends with \`Stage.created()\`;
  - skips what an earlier run did before any model call, never after it;
  - calls the model at most once per new item, or once per batch (\`Stage.batch\`) where the prompt can take several;
  - uses the ready-made stages before writing its own. For mail, \`InboxStage\` from @dxos/pipeline-email saves
    contacts and organizations (\`InboxStage.contacts\`), summarizes conversations (\`InboxStage.summaries\`) and files
    tasks (\`InboxStage.tasks\`), each skipping its own earlier work before calling the model;
    \`InboxStage.correspondents\`, \`InboxStage.threads\` and \`InboxStage.summarizedMessages\` read the context they
    need. Do not hand-write contact rules, \`buildContactGraph\` loops or task and summary prompts where these exist;
  - is checked with TestPipeline, which shows each stage's counts.
  This script files a task for each message that asks a question:
  `,
  `\`\`\`typescript\n${FILE_FOLLOW_UPS}\`\`\``,
  trim`

  A mailbox message's sender is \`message.sender.email\`. Shape the rest with effect's modules rather than loops and mutable maps: \`pipe\` from
  effect/Function, \`Array\` from effect/Array, \`Record\` from effect/Record.

  Rules:
  - Exactly one \`export default\`: an \`Operation.make({...})\` piped through \`Operation.withHandler(...)\`.
  - The key is a DXN whose last segment is camelCase (\`com.example.operation.countTasks\`, never hyphens).
  - Declare \`services: [Database.Service]\` to read or write the space; the handler returns an \`Effect\`.
  - Input defaults to \`{}\` when the user runs the script with no input, so give every input field a default or make it optional.
  - Import every type and operation the script uses by DXN, with an import attribute: the app's built-in ones and the
    ones stored in the space alike. Never look them up at run time with \`Database.resolve\` or \`DXN.make\`.
    \`import Task from 'dxn:org.dxos.type.task' with { type: 'dx-type' };\`
    \`import SetRange from 'dxn:org.dxos.operation.sheet.setRange' with { type: 'dx-operation' };\`
    The \`with { type: 'dx-type' | 'dx-operation' }\` attribute is required on every \`dxn:\` import; the run fails if
    no type or operation has that DXN. A type is the value to query, create and check with:
    \`const tasks = yield* Database.query(Filter.type(Task)).run;\`
    \`const task = yield* Database.add(Obj.make(Task, { title: 'Call back' }));\`
  - Follow a reference with \`const target = yield* Database.load(ref)\`.
  - Change an object only inside \`Obj.update(object, (object) => { object.field = value; })\`.
  - Invoke an imported operation in the script's space, passing an object as \`Ref.make(object)\` where it takes a
    reference:
    \`yield* Operation.invoke(SetRange, { sheet: Ref.make(sheet), cells: { A1: 'Email', B1: 'Count' } }, { spaceId: yield* Database.spaceId });\`
  - To ask the language model where no ready-made stage does (to draft a reply), declare \`AiService.AiService\` in \`services\`
    beside \`Database.Service\`, as an operation does, and provide a model to \`LanguageModel.generateText\`
    (\`import { AiService } from '@dxos/ai'\`, \`import * as LanguageModel from 'effect/ai/LanguageModel'\`):
    \`const { text } = yield* LanguageModel.generateText({ prompt }).pipe(Effect.provide(AiService.languageModel('com.anthropic.model.claude-haiku-4-5.default').pipe(Layer.orDie)));\`
  - \`console.log\` output is shown to the user under the editor, followed by the operation's return value.
  - Only these modules can be imported: effect (and effect/Effect, effect/Schema, effect/Array, effect/Option,
    effect/Record, effect/Stream, effect/String, effect/Function, effect/Match, effect/Duration, effect/Data, effect/Cause,
    effect/Console, effect/Layer, effect/ai/LanguageModel), @dxos/ai, @dxos/compute/Operation, @dxos/echo,
    @dxos/extractor-lib, @dxos/keys, @dxos/link, @dxos/pipeline, @dxos/pipeline-email, @dxos/types, and \`dxn:\` imports of types and operations. No network access is implied; no other
    packages.
  - A pipeline is built from \`@dxos/pipeline\`'s stages:
    \`yield* Stream.fromIterable(items).pipe(Stage.map('name', fn), Stage.filter('name', pred), Pipeline.run({ sink }))\`
    (\`import { Pipeline, Stage } from '@dxos/pipeline'\`); \`Stage.batch('name', { size }, fn)\` groups items.
  `,
].join('\n');

export const WriteScript = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.write'),
    name: 'Write script',
    description: `Replaces the whole source of a Script object (and optionally its name), or creates a new Script in the space when no script is given. To change part of an existing script, pass \`edits\` instead of \`source\`: each replaces one exact passage, which must occur once. A script that works per item of a feed reads only the items past the routine's Cursor and advances it, never the whole feed. ${SCRIPT_FORMAT}`,
    icon: 'ph--pencil--regular',
  },
  input: Schema.Struct({
    script: Schema.optional(Ref.Ref(Script.Script)).annotate({
      description:
        'The Script object to write into (the one open beside the chat, or one found by query). Omit it to create a new Script.',
    }),
    source: Schema.optional(Schema.String).annotate({
      description: 'The complete TypeScript module. Give either this or `edits`.',
    }),
    edits: Schema.optional(
      Schema.Array(
        Schema.Struct({
          oldText: Schema.String.annotate({ description: 'The exact passage to replace; it must occur once.' }),
          newText: Schema.String.annotate({ description: 'The text to put in its place; empty deletes it.' }),
        }),
      ),
    ).annotate({
      description: "Changes to the existing script's source, applied in order, instead of a whole new `source`.",
    }),
    name: Schema.optional(Schema.String).annotate({ description: 'New name for the script.' }),
  }),
  output: Schema.Struct({
    script: Schema.String.annotate({ description: 'URI of the script that was written.' }),
    advice: Schema.optional(Schema.String).annotate({
      description: 'How the script differs from the recommended way to write it; read it before running the script.',
    }),
  }),
  services: [Database.Service],
});

/** One run as the agent reads it. */
const RunResult = Schema.Struct({
  output: Schema.String.annotate({
    description: 'What the script printed, then what it returned; when it failed, the error is the last line.',
  }),
  error: Schema.optional(Schema.String).annotate({ description: 'Why the script failed; absent when it ran.' }),
});

export const RunScript = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.runOnce'),
    name: 'Run script',
    description:
      'Runs a Script object once, here in Composer against its space, and returns what it printed and returned. ' +
      'Use it to check a script you wrote; when it fails, read the error, fix the source with WriteScript, and run again.',
    icon: 'ph--play--regular',
  },
  input: Schema.Struct({
    script: Ref.Ref(Script.Script).annotate({ description: 'The Script object to run.' }),
    input: Schema.optional(Schema.Unknown).annotate({ description: "Input for the script's operation." }),
  }),
  output: RunResult,
  services: [Database.Service, Process.ManagerService],
});

export const AutomateScript = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.runOnNewItems'),
    name: 'Automate script',
    description:
      'Runs a Script object automatically on every new item in a feed — for a mailbox, on every new email. ' +
      'Creates a routine whose trigger, on the feed, fires the script itself; the script runs in this app, against its space. ' +
      'Write and check the script with WriteScript and RunScript first.',
    icon: 'ph--lightning--regular',
  },
  input: Schema.Struct({
    script: Ref.Ref(Script.Script).annotate({ description: 'The Script object to run.' }),
    source: Ref.Ref(Obj.Unknown).annotate({
      description: 'The feed to watch, or an object that has one (a Mailbox, whose feed holds its messages).',
    }),
    name: Schema.optional(Schema.String).annotate({ description: 'Name of the routine.' }),
  }),
  output: Schema.Struct({
    routine: Schema.String.annotate({ description: 'URI of the routine that was created.' }),
  }),
  services: [Database.Service],
});

export const CreatePipeline = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.createPipeline'),
    name: 'Create pipeline',
    description:
      'Creates a pipeline: a routine that runs its own Script over a feed — for a mailbox, over its email. ' +
      'The pipeline starts as a draft: its script is empty and nothing runs it yet. ' +
      'Write its script with WriteScript, check it with TestPipeline, and leave enabling it to the user unless they ask. ' +
      "The script reads the feed's items past the routine's Cursor and advances it; the trigger only decides when it runs. " +
      'For a routine that already runs a script, call ConvertToPipeline instead, which keeps the routine and its script.',
    icon: 'ph--flow-arrow--regular',
  },
  input: Schema.Struct({
    name: Schema.String.annotate({ description: 'Name of the pipeline, a few words.' }),
    source: Ref.Ref(Obj.Unknown).annotate({
      description: 'The feed the pipeline reads, or an object that has one (a Mailbox, whose feed holds its messages).',
    }),
    description: Schema.optional(Schema.String).annotate({
      description: 'What the pipeline does, in a sentence the user would recognise as their request.',
    }),
  }),
  output: Schema.Struct({
    routine: Schema.String.annotate({ description: 'URI of the pipeline (a Routine). Pass it to TestPipeline.' }),
    script: Schema.String.annotate({ description: "URI of the pipeline's Script. Pass it to WriteScript." }),
  }),
  services: [Database.Service],
});

export const ConvertToPipeline = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.convertToPipeline'),
    name: 'Convert to pipeline',
    description:
      'Turns a routine that already runs a Script into a pipeline, in place: the Routine, its Script, their ids, ' +
      'everything stored under them (a chat) and the run history are kept. ' +
      "The routine's trigger becomes a feed trigger, which keeps a cursor in the feed; it stays switched on or off as it was. " +
      'Then rewrite the script as a pipeline of stages with WriteScript and check it with TestPipeline.',
    icon: 'ph--flow-arrow--regular',
  },
  input: Schema.Struct({
    routine: Ref.Ref(Routine.Routine).annotate({
      description: 'The routine to convert; its action must be a Script.',
    }),
    source: Schema.optional(Ref.Ref(Obj.Unknown)).annotate({
      description:
        "The feed the pipeline reads, or an object that has one (a Mailbox). Omit it when the routine's trigger already watches the feed.",
    }),
  }),
  output: Schema.Struct({
    routine: Schema.String.annotate({
      description: 'URI of the pipeline (the same Routine). Pass it to TestPipeline.',
    }),
    script: Schema.String.annotate({ description: "URI of the pipeline's Script. Pass it to WriteScript." }),
  }),
  services: [Database.Service],
});

/** What one stage of a pipeline did over a run, as the agent reads it. */
const StageCounts = Schema.Struct({
  id: Schema.String.annotate({ description: "The stage's name; the sink is the last one." }),
  kind: Schema.String.annotate({ description: 'What built the stage: map, filter, batch, window or sink.' }),
  received: Schema.Number.annotate({ description: 'Items that reached the stage.' }),
  passed: Schema.Number.annotate({ description: 'Items the stage passed on.' }),
  created: Schema.optional(Schema.Number).annotate({
    description: 'Artifacts the stage said it created with Stage.created; absent when it said none.',
  }),
});

export const TestPipeline = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.runPipelineTest'),
    name: 'Test pipeline',
    description:
      "Runs a pipeline's script once and records the run in the pipeline's history. A script that reads past the routine's Cursor reads the items past its own position: everything on the first test, and only what arrived since on the next. " +
      "Returns what the script printed and each stage's counts, in pipeline order, which the user also reads on the pipeline's page. " +
      'Judge the run by the stages: items that reached the sink with nothing created is what a second run of a pipeline that skips its own earlier work looks like, ' +
      'while no stages at all means the script ran no pipeline. When it fails, fix the source with WriteScript and test again.',
    icon: 'ph--flask--regular',
  },
  input: Schema.Struct({
    routine: Ref.Ref(Routine.Routine).annotate({
      description: 'The pipeline: the Routine object CreatePipeline returned.',
    }),
    fromStart: Schema.optional(Schema.Boolean).annotate({
      description:
        'Move the pipeline back to the start of its feed first, so the test reads every item again: use it to check a fix. ' +
        'Stages that skip their own earlier work repeat only what saved nothing.',
    }),
  }),
  output: Schema.Struct({
    ...RunResult.fields,
    stages: Schema.Array(StageCounts).annotate({
      description: 'What each stage of the run did, in pipeline order with the sink last; empty when no stage ran.',
    }),
  }),
  services: [Database.Service, Process.ManagerService],
});

export const DeployPipeline = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.deployPipeline'),
    name: 'Deploy pipeline',
    description:
      'Switches a pipeline on, so its script runs by itself on every new item in its feed (on EDGE when its trigger is remote); or pauses one. ' +
      'Nothing is published: each run reads the script as it is then, so an edit takes effect from the next run. ' +
      'Deploy only a pipeline whose last test passed, and only when the user asks.',
    icon: 'ph--rocket-launch--regular',
  },
  input: Schema.Struct({
    routine: Ref.Ref(Routine.Routine).annotate({
      description: 'The pipeline: the Routine object CreatePipeline returned.',
    }),
    enabled: Schema.optional(Schema.Boolean).annotate({
      description: 'False pauses the pipeline. Defaults to true.',
    }),
  }),
  output: Schema.Struct({
    deployed: Schema.Boolean.annotate({ description: 'Whether the pipeline now runs on new items.' }),
  }),
  services: [Database.Service],
});

export const Create = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.createFunction'),
    name: 'Create',
    description: `Creates a new function with TypeScript source code and adds it to the space. ${FUNCTION_FORMAT} ${AVAILABLE_PACKAGES}`,
    icon: 'ph--code--regular',
  },
  input: Schema.Struct({
    name: Schema.String.annotate({
      description: 'Name of the function.',
    }),
    source: Schema.optional(Schema.String).annotate({
      description: 'TypeScript source code for the function.',
    }),
    templateId: Schema.optional(Schema.String).annotate({
      description: 'ID of a template to use as the initial source.',
    }),
  }),
  output: Schema.Struct({
    function: FunctionId,
  }),
  services: [Database.Service],
});

export const Read = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.read'),
    name: 'Read',
    description: 'Reads the source code and metadata of a function.',
    icon: 'ph--file-text--regular',
  },
  input: Schema.Struct({
    function: FunctionRef,
  }),
  output: Schema.Struct({
    name: Schema.optional(Schema.String),
    source: Schema.String,
    description: Schema.optional(Schema.String),
  }),
  services: [Database.Service],
});

// The edit descriptions feed the script skill's LLM tool definition (and its memoized
// fixtures), so the schema stays local and context-tuned; the apply logic is shared via `Doc.applyEdits`.
const Edit = Schema.Struct({
  oldString: Schema.String.annotate({
    description: 'The text to find in the source.',
  }),
  newString: Schema.String.annotate({
    description: 'The text to replace it with.',
  }),
  replaceAll: Schema.optional(Schema.Boolean).annotate({
    description: 'If true, replaces all occurrences. Defaults to false (first occurrence only).',
  }),
});

export const Update = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.update'),
    name: 'Update',
    description: `Updates the source code or metadata of a function. ${FUNCTION_FORMAT}`,
    icon: 'ph--pencil--regular',
  },
  input: Schema.Struct({
    function: FunctionRef,
    name: Schema.optional(Schema.String).annotate({
      description: 'New name for the function.',
    }),
    description: Schema.optional(Schema.String).annotate({
      description: 'New description for the function.',
    }),
    edits: Schema.optional(Schema.Array(Edit)).annotate({
      description: 'Edits to apply to the source. Each edit finds oldString and replaces it with newString.',
    }),
  }),
  output: Schema.Struct({
    function: FunctionId,
  }),
  services: [Database.Service],
});

export const Delete = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.delete'),
    name: 'Delete',
    description: 'Deletes a function and its source from the space.',
    icon: 'ph--trash--regular',
  },
  input: Schema.Struct({
    function: FunctionRef,
  }),
  output: Schema.Void,
  services: [Database.Service],
}).pipe(Operation.mutation('destructive'));

export const Deploy = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.deploy'),
    name: 'Deploy',
    description: `Deploys a function to the Edge runtime. The function source must follow the required format: a single export default of Operation.pipe(Operation.withHandler(Effect.fn(function* (...) { ... }))). See the Create operation description for a full example.`,
    icon: 'ph--rocket-launch--regular',
  },
  input: Schema.Struct({
    function: FunctionRef,
  }),
  output: Schema.Struct({
    function: FunctionId,
    functionUrl: Schema.optional(Schema.String).annotate({
      description: 'The URL of the deployed function.',
    }),
  }),
  services: [Database.Service, EdgeHttpClientService, Identity.Service, ConfigService],
});

// Destructive, since the code it runs can delete.
export const Invoke = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.invoke'),
    name: 'Invoke',
    description: 'Invokes a deployed Edge function with the given payload.',
    icon: 'ph--play--regular',
  },
  input: Schema.Struct({
    function: FunctionRef,
    payload: Schema.optional(Schema.Unknown).annotate({
      description: 'The input payload to pass to the function.',
    }),
  }),
  output: Schema.Struct({
    response: Schema.Unknown.annotate({
      description: 'The response from the function.',
    }),
  }),
  services: [Database.Service, EdgeHttpClientService],
}).pipe(Operation.mutation('destructive'));

const InvocationSpanSchema = Schema.Struct({
  id: Schema.String.annotate({
    description: 'The invocation ID.',
  }),
  timestamp: Schema.Number.annotate({
    description: 'Start time of the invocation (epoch ms).',
  }),
  duration: Schema.Number.annotate({
    description: 'Duration in milliseconds.',
  }),
  outcome: Schema.String.annotate({
    description: 'Invocation outcome: success, failure, or pending.',
  }),
  input: Schema.ObjectKeyword.annotate({
    description: 'The input payload passed to the function.',
  }),
  error: Schema.optional(Schema.ObjectKeyword).annotate({
    description: 'Error details if the invocation failed.',
  }),
});

export const InspectInvocations = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.inspectInvocations'),
    name: 'InspectInvocations',
    description: 'Queries the invocation trace feed for a function, returning its invocation history.',
    icon: 'ph--magnifying-glass--regular',
  },
  input: Schema.Struct({
    function: FunctionRef,
    limit: Schema.optional(Schema.Number).annotate({
      description: 'Maximum number of invocations to return. Defaults to 20.',
    }),
  }),
  output: Schema.Struct({
    invocations: Schema.Array(InvocationSpanSchema).annotate({
      description: 'List of invocation spans, most recent first.',
    }),
    total: Schema.Number.annotate({
      description: 'Total number of invocations found.',
    }),
  }),
  services: [Database.Service],
});

const DeployedFunctionSchema = Schema.Struct({
  key: Schema.optional(Schema.String).annotate({
    description: 'Unique key identifying the function. Pass to InstallFunction to install it.',
  }),
  name: Schema.String.annotate({
    description: 'Display name of the function.',
  }),
  version: Schema.String.annotate({
    description: 'Semantic version of the deployed function.',
  }),
  description: Schema.optional(Schema.String).annotate({
    description: 'Description of what the function does.',
  }),
  updated: Schema.optional(Schema.String).annotate({
    description: 'ISO timestamp of the last deployment.',
  }),
});

export const QueryDeployedFunctions = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.queryDeployed'),
    name: 'QueryDeployedFunctions',
    description: 'Lists all functions deployed to the EDGE runtime. Use InstallFunction to add one to the space.',
    icon: 'ph--list--regular',
  },
  input: Schema.Void,
  output: Schema.Struct({
    functions: Schema.Array(DeployedFunctionSchema).annotate({
      description: 'List of deployed functions.',
    }),
  }),
  services: [EdgeHttpClientService],
});

export const InstallFunction = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.script.install'),
    name: 'InstallFunction',
    description:
      'Installs a deployed EDGE function into the current space by key. The returned function ID can be passed directly to Invoke.',
    icon: 'ph--download--regular',
  },
  input: Schema.Struct({
    key: Schema.String.annotate({
      description: 'The unique key of the deployed function to install (from QueryDeployedFunctions).',
    }),
  }),
  output: Schema.Struct({
    function: FunctionId,
    name: Schema.String.annotate({
      description: 'Name of the installed function.',
    }),
    version: Schema.String.annotate({
      description: 'Version of the installed function.',
    }),
  }),
  services: [Database.Service, Hypergraph.Service, EdgeHttpClientService],
});
