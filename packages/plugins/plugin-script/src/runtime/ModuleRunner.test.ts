//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { build } from 'esbuild-wasm';
import { expect } from 'vitest';

import { AiService } from '@dxos/ai';
import {
  ProcessManager,
  ProcessOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  ScriptRunner,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, DXN, Feed, Filter, Obj, Ref, Type } from '@dxos/echo';
import { MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import { Cursor } from '@dxos/link';
import { Text } from '@dxos/schema';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';

import {
  COUNT_COMPANIES,
  COUNT_EMAILS,
  COUNT_EMAILS_SHEET,
  FILE_FOLLOW_UPS,
  FILE_FOLLOW_UPS_LIST,
  INBOX_DIGEST,
  SUPPORT_INBOX,
} from '../skills/examples/index.ts';
import {
  AutomateScript,
  ConvertToPipeline,
  CreatePipeline,
  DeployPipeline,
  ScriptHandlers,
  TestPipeline,
  WriteScript,
} from '../skills/functions/index.ts';
import * as ModuleRunner from './ModuleRunner.ts';
import { SCRIPT_MODULES } from './modules.ts';
import { runOnce } from './run-once.ts';

// Stand-ins for the inbox's mailbox and the sheet: the example script finds both by typename.
const Mailbox = Type.makeObject(DXN.make('org.dxos.type.mailbox', '0.1.0'))(
  Schema.Struct({ feed: Ref.Ref(Feed.Feed) }),
);
const Sheet = Type.makeObject(DXN.make('org.dxos.type.sheet', '0.1.0'))(Schema.Struct({ name: Schema.String }));

/** The sheet operations the example calls by key, over one in-memory grid. */
const sheetOperations = (cells: Record<string, string | number>) =>
  OperationHandlerSet.make(
    Operation.make({
      // eslint-disable-next-line @dxos/rules/operation-key-shape -- the sheet's own key, which the example calls.
      meta: { key: DXN.make('org.dxos.operation.sheet.getRange'), name: 'Get range' },
      input: Schema.Any,
      output: Schema.Any,
    }).pipe(
      Operation.withHandler(() =>
        Effect.sync(() => {
          const rows = Math.max(1, ...Object.keys(cells).map((cell) => Number(cell.slice(1))));
          return { values: Array.from({ length: rows }, (_, row) => [cells[`A${row + 1}`], cells[`B${row + 1}`]]) };
        }),
      ),
    ),
    Operation.make({
      // eslint-disable-next-line @dxos/rules/operation-key-shape -- the sheet's own key, which the example calls.
      meta: { key: DXN.make('org.dxos.operation.sheet.setRange'), name: 'Set range' },
      input: Schema.Any,
      output: Schema.Void,
    }).pipe(Operation.withHandler((input) => Effect.sync(() => void Object.assign(cells, input.cells)))),
  );

/** The app keeps its operations' records in the registry, which is where a script's `dxn:` import finds them. */
const registerOperations = (handlers: OperationHandlerSet.OperationHandlerSet) =>
  Effect.gen(function* () {
    const { db } = yield* Database.Service;
    db.registry.add(handlers.definitions().map((definition) => Operation.serialize(definition)));
  });

const message = (email: string, text = 'Hi') =>
  Message.make({ created: new Date().toISOString(), sender: { email }, blocks: [{ _tag: 'text', text }] });

const Contact = Type.makeObject(DXN.make('com.example.type.contact', '0.1.0'))(
  Schema.Struct({ email: Schema.String, count: Schema.Number }),
);

/** Every model call the scripts of a test made, by the prompt's first words. */
const modelCalls: string[] = [];

/** A model that files one task for each email and summarizes a conversation in one sentence. */
const fakeAi = Layer.succeed(
  AiService.AiService,
  AiService.make({
    languageModel: () =>
      Layer.effect(
        LanguageModel.LanguageModel,
        LanguageModel.make({
          generateText: ({ prompt }) =>
            Effect.sync(() => {
              const tasks = JSON.stringify(prompt).includes('List the tasks');
              modelCalls.push(tasks ? 'tasks' : 'summary');
              return [
                { type: 'text', text: tasks ? JSON.stringify({ tasks: [{ title: 'Reply' }] }) : 'A short exchange.' },
              ];
            }),
          streamText: () => Stream.empty,
        }),
      ),
  }),
);

/** The inbox's AddSummary, over a list of the summaries it saved. */
const addSummaryOperation = (summaries: string[]) =>
  OperationHandlerSet.make(
    Operation.make({
      // eslint-disable-next-line @dxos/rules/operation-key-shape -- the inbox's own key, which the example calls.
      meta: { key: DXN.make('org.dxos.operation.inbox.addSummary'), name: 'Add summary' },
      input: Schema.Any,
      output: Schema.Struct({ added: Schema.Boolean }),
    }).pipe(
      Operation.withHandler((input) =>
        Effect.sync(() => {
          summaries.push(input.message);
          return { added: true };
        }),
      ),
    ),
  );

/** A service no operation wraps: a script reaches it only through its process's broker. */
const Greeter = Context.Service<{ readonly greet: (name: string) => string }>('com.example/Greeter');

const transpile = ModuleRunner.makeTranspile(build);

/** The runner over the test database and handler set, as the app's per-space service provider builds it. */
const runnerLayer = (modules: Readonly<Record<string, ModuleRunner.ModuleLoader>>) =>
  Layer.effect(
    ScriptRunner.Service,
    Effect.gen(function* () {
      const context = yield* Effect.context<Database.Service>();
      const operations = yield* OperationHandlerSet.OperationHandlerProvider;
      return ModuleRunner.make({ modules, transpile, context, operations });
    }),
  );

/** A local runtime whose script backend is the module runner: what `Operation.invoke` of a script reaches in the app. */
// Every trace message the runs of a test wrote, so a test can read what each pipeline stage reported.
const traced: Trace.Message[] = [];

/** The stage events written since the last call, as `[id, in, out]`. */
const takeStages = (): (string | number)[][] =>
  traced
    .splice(0)
    .flatMap(Trace.flatten)
    .flatMap((event) => (Trace.isOfType(Trace.PipelineStage, event) ? [event.data] : []))
    // A stage's created count follows its in and out only where the stage reported one.
    .map((stage) => [stage.id, stage.in, stage.out, ...(stage.created !== undefined ? [stage.created] : [])]);

/** The Cursor ranges written since the last {@link takeStages} or {@link takeItems}, as `[from, to]`. */
const ranges = (): string[][] =>
  traced
    .flatMap(Trace.flatten)
    .flatMap((event) => (Trace.isOfType(Trace.PipelineSource, event) ? [[event.data.from, event.data.to]] : []));

/** The item events written since the last call, as `[item, stage, status]`. */
const takeItems = (): string[][] =>
  traced
    .splice(0)
    .flatMap(Trace.flatten)
    .flatMap((event) =>
      Trace.isOfType(Trace.PipelineItem, event) ? [[event.data.item, event.data.stage, event.data.status]] : [],
    );

const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerSet.make(), modules = SCRIPT_MODULES) =>
  ProcessOperationInvoker.layer.pipe(
    Layer.provideMerge(UnifiedProcessManager.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(RemoteProcessManager.layerNoop),
    Layer.provideMerge(RemoteTraceMonitor.layerNoop),
    Layer.provide(
      ServiceBroker.layerRequirements(
        ScriptRunner.Service,
        Database.Service,
        Greeter,
        MemoryService.MemoryService,
        AiService.AiService,
      ),
    ),
    Layer.provide(runnerLayer(modules)),
    Layer.provide(Layer.succeed(Greeter, { greet: (name: string) => `hello ${name}` })),
    Layer.provide(fakeAi),
    Layer.provide(KeyValueStore.layerMemory),
    Layer.provideMerge(MemorySqlite.layerMemory),
    Layer.provideMerge(OperationHandlerSet.provide(handlers)),
    Layer.provideMerge(Registry.layer),
    Layer.provide(Layer.succeed(Trace.TraceSink, { write: (message) => traced.push(message) })),
    Layer.provideMerge(TestDatabaseLayer({ types })),
  );

/** The feed a feed trigger reads and how many items it takes a run; nothing for a trigger of another kind. */
const feedOf = ({ spec }: Trigger.Trigger) => (spec?.kind === 'feed' ? [spec.feed?.uri, spec.batchSize] : []);

/** Runs `code` as a TypeScript module script, as "Run once" does: what it printed and returned, or its error. */
const run = (code: string, input?: unknown) =>
  runOnce(
    Operation.makeScript({
      meta: { key: DXN.make('com.example.operation.script.test') },
      source: Operation.inlineScript(code),
    }),
    input,
  );

const ECHO = `
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';

const Echo = Operation.make({
  meta: { key: DXN.make('com.example.operation.script.echo'), name: 'Echo' },
  input: Schema.Struct({ text: Schema.String }),
  output: Schema.Struct({ text: Schema.String }),
});

export default Echo.pipe(
  Operation.withHandler((input) =>
    Effect.sync(() => {
      console.log('echoing', input.text);
      return { text: input.text.toUpperCase() };
    }),
  ),
);
`;

const COUNT = `
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN, Database, Filter, Obj } from '@dxos/echo';

const CountEmails = Operation.make({
  meta: { key: DXN.make('com.example.operation.script.countEmails'), name: 'Count emails' },
  input: Schema.Struct({ from: Schema.Array(Schema.String) }),
  output: Schema.Struct({ updated: Schema.Number }),
  services: [Database.Service],
});

export default CountEmails.pipe(
  Operation.withHandler(({ from }) =>
    Effect.gen(function* () {
      const contacts = yield* Database.query(Filter.type(DXN.make('com.example.type.contact'))).run;
      for (const contact of contacts) {
        Obj.update(contact, (contact) => {
          contact.count = from.filter((email) => email === contact.email).length;
        });
      }
      return { updated: contacts.length };
    }),
  ),
);
`;

const COUNT_STORED = `
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Obj, Type } from '@dxos/echo';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.countStored') },
  input: Schema.Struct({}),
  output: Schema.Array(Schema.Number),
  services: [Database.Service],
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const types = yield* Database.query(Filter.type(Type.Type)).run;
      const contactType = types.find((type) => Type.getTypename(type) === 'com.example.type.storedContact');
      const contacts = yield* Database.query(Filter.type(contactType)).run;
      for (const contact of contacts) {
        Obj.update(contact, (contact) => {
          contact.count = 7;
        });
      }
      return contacts.map((contact) => contact.count);
    }),
  ),
);
`;

/**
 * An operation another plugin would own: the script reaches it by key alone, without importing it.
 * Its stub handler records each input in `calls`.
 */
const makeDouble = (calls: unknown[]) =>
  Operation.make({
    meta: { key: DXN.make('com.example.operation.double'), name: 'Double' },
    input: Schema.Struct({ value: Schema.Number }),
    output: Schema.Struct({ value: Schema.Number }),
  }).pipe(
    Operation.withHandler((input) =>
      Effect.sync(() => {
        calls.push(input);
        return { value: input.value * 2 };
      }),
    ),
  );

const RESOLVE = `
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN } from '@dxos/echo';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.resolve') },
  input: Schema.Struct({ key: Schema.String }),
  output: Schema.Number,
  services: [Database.Service],
}).pipe(
  Operation.withHandler(({ key }) =>
    Effect.gen(function* () {
      const Double = yield* Database.resolve(key);
      const { value } = yield* Operation.invoke(Double, { value: 21 }, { spaceId: yield* Database.spaceId });
      return value;
    }),
  ),
);
`;

const COUNT_DXN = `
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Obj } from '@dxos/echo';
import StoredContact from 'dxn:com.example.type.storedContact' with { type: 'dx-type' };
import AddNumbers from 'dxn:com.example.operation.addNumbers' with { type: 'dx-operation' };

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.countDxn') },
  input: Schema.Struct({}),
  output: Schema.Struct({ counts: Schema.Array(Schema.Number), operation: Schema.String }),
  services: [Database.Service],
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const contacts = yield* Database.query(Filter.type(StoredContact)).run;
      for (const contact of contacts) {
        Obj.update(contact, (contact) => {
          contact.count = 3;
        });
      }
      return { counts: contacts.map((contact) => contact.count), operation: AddNumbers.meta.name };
    }),
  ),
);
`;

describe('ModuleRunner', () => {
  it.effect(
    'runs the default-exported operation and prints its output',
    Effect.fnUntraced(function* () {
      const result = yield* run(ECHO, { text: 'hi' });
      expect(result.error).toBeUndefined();
      expect(result.output).toContain('echoing hi');
      expect(JSON.parse(result.output.split('\n').slice(1).join('\n'))).toEqual({ text: 'HI' });
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'binds an array input to the input fields in order, as a sheet formula passes its arguments',
    Effect.fnUntraced(function* () {
      const result = yield* run(ECHO, ['hi']);
      expect(result.error).toBeUndefined();
      expect(result.output).toContain('echoing hi');
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'reads and updates objects through the database service',
    Effect.fnUntraced(
      function* () {
        const alice = yield* Database.add(Obj.make(Contact, { email: 'alice@example.com', count: 0 }));
        const bob = yield* Database.add(Obj.make(Contact, { email: 'bob@example.com', count: 0 }));
        const result = yield* run(COUNT, { from: ['alice@example.com', 'bob@example.com', 'alice@example.com'] });
        expect(result.error).toBeUndefined();
        expect(alice.count).toBe(2);
        expect(bob.count).toBe(1);
      },
      Effect.provide(testLayer([Contact])),
    ),
  );

  it.effect(
    'finds objects of a type stored in the space through its type entity, as the skill tells the agent to',
    Effect.fnUntraced(function* () {
      const StoredContact = Type.makeObject(DXN.make('com.example.type.storedContact', '0.1.0'))(
        Schema.Struct({ email: Schema.String, count: Schema.Number }),
      );
      const type = yield* Database.addType(StoredContact);
      yield* Database.add(Obj.make(Type.assertObject(type), { email: 'alice@example.com', count: 0 }));
      const result = yield* run(COUNT_STORED);
      expect(result.error).toBeUndefined();
      expect(JSON.parse(result.output)).toEqual([7]);
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'resolves a dxn: import of a stored type and an operation from the space',
    Effect.fnUntraced(
      function* () {
        const StoredContact = Type.makeObject(DXN.make('com.example.type.storedContact', '0.1.0'))(
          Schema.Struct({ email: Schema.String, count: Schema.Number }),
        );
        const type = yield* Database.addType(StoredContact);
        yield* Database.add(Obj.make(Type.assertObject(type), { email: 'alice@example.com', count: 0 }));
        yield* Database.add(
          Operation.serialize(
            Operation.make({
              meta: { key: DXN.make('com.example.operation.addNumbers'), name: 'Add numbers' },
              input: Schema.Struct({ a: Schema.Number, b: Schema.Number }),
              output: Schema.Number,
            }),
          ),
        );
        const result = yield* run(COUNT_DXN);
        expect(result.error).toBeUndefined();
        expect(JSON.parse(result.output)).toEqual({ counts: [3], operation: 'Add numbers' });
      },
      Effect.provide(testLayer([Operation.PersistentOperation])),
    ),
  );

  it.effect(
    'creates an object of a built-in type it resolves by DXN',
    Effect.fnUntraced(
      function* () {
        const result = yield* run(`
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Obj } from '@dxos/echo';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.addContact') },
  input: Schema.Struct({}),
  output: Schema.String,
  services: [Database.Service],
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const Contact = yield* Database.resolve('dxn:com.example.type.contact');
      const contact = yield* Database.add(Obj.make(Contact, { email: 'ada@example.com', count: 0 }));
      return contact.email;
    }),
  ),
);
`);
        expect(result.error).toBeUndefined();
        expect(result.output).toContain('ada@example.com');
        const contacts = yield* Database.query(Filter.type(Contact)).run;
        expect(contacts.map((contact) => contact.email)).toEqual(['ada@example.com']);
      },
      Effect.provide(testLayer([Contact])),
    ),
  );

  it.effect(
    'fails a dxn: import with no type attribute or no match in the space',
    Effect.fnUntraced(function* () {
      const untyped = yield* run(`import X from 'dxn:com.example.type.storedContact';\nexport default X;`);
      expect(untyped.error).toMatch(/needs an import attribute/);
      const missing = yield* run(
        `import X from 'dxn:com.example.type.missing' with { type: 'dx-type' };\nexport default X;`,
      );
      expect(missing.error).toMatch(/No type found for "dxn:com.example.type.missing"/);
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'reports invalid input as the script failing',
    Effect.fnUntraced(function* () {
      const result = yield* run(ECHO, { text: 42 });
      expect(result.error).toMatch(/^Invalid input/);
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'refuses a module outside the allowed set',
    Effect.fnUntraced(function* () {
      const result = yield* run(`import fs from 'node:fs';\nexport default fs;`);
      expect(result.error).toMatch(/cannot import 'node:fs'/);
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'requires a default-exported operation with a handler',
    Effect.fnUntraced(function* () {
      const result = yield* run(`export const value = 1;`);
      expect(result.error).toMatch(/export default/);
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'reports a compile error',
    Effect.fnUntraced(function* () {
      const result = yield* run(`export default {`);
      expect(result.error).toMatch(/did not compile/);
    }, Effect.provide(testLayer())),
  );

  it.effect(
    "prints what the handler logs through Effect's Console",
    Effect.fnUntraced(function* () {
      const result = yield* run(`
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.consoleLog') },
  input: Schema.Struct({}),
  output: Schema.Void,
}).pipe(Operation.withHandler(() => Console.log('from effect')));
`);
      expect(result.error).toBeUndefined();
      expect(result.output).toBe('from effect');
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'resolves a service no operation exposes through the service broker',
    Effect.fnUntraced(function* () {
      const result = yield* run(`
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { DXN } from '@dxos/keys';

const Greeter = Context.Service('com.example/Greeter');

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.greet') },
  input: Schema.Struct({}),
  output: Schema.String,
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const greeter = yield* ServiceBroker.get(Greeter);
      return greeter.greet('module');
    }),
  ),
);
`);
      expect(result.error).toBeUndefined();
      expect(result.output).toBe('hello module');
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'provides the services a script declares, as an operation declares them',
    Effect.fnUntraced(function* () {
      const result = yield* run(`
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';

const Greeter = Context.Service('com.example/Greeter');

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.greetDeclared') },
  input: Schema.Struct({}),
  output: Schema.String,
  services: [Greeter],
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const greeter = yield* Greeter;
      return greeter.greet('declared');
    }),
  ),
);
`);
      expect(result.error).toBeUndefined();
      expect(result.output).toBe('hello declared');
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'fails the script, naming the service, when the broker serves no such service',
    Effect.fnUntraced(function* () {
      const result = yield* run(`
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { DXN } from '@dxos/keys';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.missingService') },
  input: Schema.Struct({}),
  output: Schema.Void,
}).pipe(Operation.withHandler(() => Effect.asVoid(ServiceBroker.get(Context.Service('com.example/Missing')))));
`);
      expect(result.error).toMatch(/com\.example\/Missing/);
    }, Effect.provide(testLayer())),
  );

  describe('logging', () => {
    /** A module whose handler body is `body`, run as an `Effect.gen` with every module a logging script reaches. */
    const handlerScript = (body: string) => `
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.logging') },
  input: Schema.Struct({}),
  output: Schema.Any,
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
${body}
    }),
  ),
);
`;

    it.effect(
      'answers with what was printed even when the handler returns nothing',
      Effect.fnUntraced(function* () {
        const result = yield* run(handlerScript(`console.log('ran');`));
        expect(result).toEqual({ output: 'ran', stages: [] });
      }, Effect.provide(testLayer())),
    );

    it.effect(
      'prints console.log, info, warn, error and debug, in order',
      Effect.fnUntraced(function* () {
        const result = yield* run(
          handlerScript(`
console.log('log');
console.info('info');
console.warn('warn');
console.error('error');
console.debug('debug');`),
        );
        expect(result.error).toBeUndefined();
        expect(result.output.split('\n')).toEqual(['log', 'info', 'warn', 'error', 'debug']);
      }, Effect.provide(testLayer())),
    );

    it.effect(
      "prints what the handler logs through Effect's logger",
      Effect.fnUntraced(function* () {
        const result = yield* run(
          handlerScript(`
yield* Effect.log('logged');
yield* Effect.logWarning('warned');`),
        );
        expect(result.error).toBeUndefined();
        expect(result.output).toContain('logged');
        expect(result.output).toContain('warned');
      }, Effect.provide(testLayer())),
    );

    it.effect(
      'keeps what was printed before the handler failed, and reports the failure',
      Effect.fnUntraced(function* () {
        const result = yield* run(
          handlerScript(`
console.log('step 1');
yield* Console.log('step 2');
return yield* Effect.fail(new Error('parse failed'));`),
        );
        expect(result.error).toBe('parse failed');
        expect(result.output.split('\n')).toEqual(['step 1', 'step 2', 'Error: parse failed']);
      }, Effect.provide(testLayer())),
    );

    it.effect(
      'reports a TypeError the handler throws, with what it printed first',
      Effect.fnUntraced(function* () {
        const result = yield* run(
          handlerScript(`
console.log('entered');
const input = undefined;
return input.sender;`),
        );
        expect(result.error).toBe("Cannot read properties of undefined (reading 'sender')");
        expect(result.output.startsWith('entered\n')).toBe(true);
      }, Effect.provide(testLayer())),
    );

    it.effect(
      'reports a throw inside a stream stage, with what earlier elements printed',
      Effect.fnUntraced(function* () {
        const result = yield* run(
          handlerScript(`
yield* Stream.fromIterable([1, 2, 3]).pipe(
  Stream.map((value) => {
    if (value === 3) {
      throw new Error('bad element ' + value);
    }
    console.log('element', value);
    return value;
  }),
  Stream.runDrain,
);
console.log('unreachable');`),
        );
        expect(result.error).toBe('bad element 3');
        expect(result.output.split('\n')).toEqual(['element 1', 'element 2', 'Error: bad element 3']);
      }, Effect.provide(testLayer())),
    );
  });

  const cells: Record<string, string | number> = {};
  const companyCells: Record<string, string | number> = {};
  const pipelineCells: Record<string, string | number> = {};
  it.effect(
    "counts each sender with the email pipeline's stats stage, and the next run recounts the mailbox",
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        yield* Database.add(Obj.make(Sheet, { name: COUNT_EMAILS_SHEET }));
        yield* registerOperations(sheetOperations(cells));
        yield* Feed.append(feed, [message('ada@example.com'), message('ben@example.com'), message('ada@example.com')]);
        yield* Database.flush({ indexes: true });

        const first = yield* run(COUNT_EMAILS);
        expect(first.error).toBeUndefined();
        expect(cells).toMatchObject({ A2: 'ada@example.com', B2: 2, A3: 'ben@example.com', B3: 1 });

        yield* Feed.append(feed, [message('ben@example.com'), message('cy@example.com')]);
        yield* Database.flush({ indexes: true });
        const second = yield* run(COUNT_EMAILS);
        expect(second.error).toBeUndefined();
        expect(second.output).toContain('counted 5 messages');
        expect(cells).toMatchObject({ B2: 2, B3: 2, A4: 'cy@example.com', B4: 1 });
      },
      Effect.provide(testLayer([Feed.Feed, Mailbox, Message.Message, Sheet], sheetOperations(cells))),
    ),
  );

  it.effect(
    "counts each company's email and reports what every stage of the pipeline passed on",
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        yield* Database.add(Obj.make(Sheet, { name: COUNT_EMAILS_SHEET }));
        yield* registerOperations(sheetOperations(companyCells));
        yield* Feed.append(feed, [
          message('ada@lumen.example'),
          message('eli@gmail.com'),
          message('ben@lumen.example'),
          message('chen@northwind.example'),
        ]);
        yield* Database.flush({ indexes: true });

        takeStages();
        const result = yield* run(COUNT_COMPANIES);
        expect(result.error).toBeUndefined();
        expect(takeStages()).toEqual([
          ['company', 4, 4],
          ['skip-free-mail', 4, 3],
          ['sink', 3, 3],
        ]);
        expect(companyCells).toMatchObject({
          A1: 'Company',
          A2: 'lumen.example',
          B2: 2,
          A3: 'northwind.example',
          B3: 1,
        });
      },
      Effect.provide(testLayer([Feed.Feed, Mailbox, Message.Message, Sheet], sheetOperations(companyCells))),
    ),
  );

  it.effect(
    'files a task for each message that asks a question, and the next run files only the new ones',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        const followUps = yield* Database.add(TaskSet.make({ name: FILE_FOLLOW_UPS_LIST }));
        // The position a routine binds as the script's `cursor` input.
        const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(followUps) }));
        yield* Feed.append(feed, [
          message('ada@example.com', 'Can you resend the invoice?'),
          message('ben@example.com', 'Thanks, all sorted.'),
        ]);
        yield* Database.flush({ indexes: true });

        takeStages();
        const first = yield* run(FILE_FOLLOW_UPS, { cursor: Ref.make(cursor) });
        expect(first.error).toBeUndefined();
        // The host writes how far the run moved the Cursor, though the script advances it itself.
        const afterFirst = cursor.max;
        expect(ranges()).toEqual([['', afterFirst]]);
        expect(takeStages()).toEqual([
          ['asks-a-question', 2, 1],
          ['not-filed', 1, 1],
          // The sink reports under the list it files into, with the task it created.
          [FILE_FOLLOW_UPS_LIST, 1, 1, 1],
        ]);
        expect(followUps.tasks.map((ref) => ref.peek()?.title)).toEqual([
          'Reply to ada@example.com: Can you resend the invoice?',
        ]);
        // The script imports `Cursor` from `@dxos/link` and advances the routine's position itself.
        expect(cursor.max).toBeDefined();
        expect(cursor.lastTick).toBeDefined();

        yield* Feed.append(feed, [message('cy@example.com', 'When is the next release?')]);
        yield* Database.flush({ indexes: true });
        const second = yield* run(FILE_FOLLOW_UPS, { cursor: Ref.make(cursor) });
        expect(second.error).toBeUndefined();
        expect(second.output).toContain('filed 1 follow-ups');
        expect(ranges()).toEqual([[afterFirst, cursor.max]]);
        // The second run reads only the message that arrived since the first.
        expect(takeStages()).toEqual([
          ['asks-a-question', 1, 1],
          ['not-filed', 1, 1],
          [FILE_FOLLOW_UPS_LIST, 1, 1, 1],
        ]);
        expect(followUps.tasks).toHaveLength(2);
      },
      Effect.provide(testLayer([Cursor.Cursor, Feed.Feed, Mailbox, Message.Message, Task.Task, TaskSet.TaskSet])),
    ),
  );

  it.effect(
    'runs the support stages over the mail past its own position, and reports each message in each stage',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        const support = yield* Database.add(TaskSet.make({ name: 'Support' }));
        const ada = message('ada@lumen.example', 'Please reset my password.');
        yield* Feed.append(feed, [ada]);
        // The position a routine binds as the script's `cursor` input.
        const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(support) }));
        yield* Database.flush({ indexes: true });

        traced.splice(0);
        const first = yield* run(SUPPORT_INBOX, { cursor: Ref.make(cursor) });
        expect(first.error).toBeUndefined();
        const statuses = takeItems().filter(([item]) => item === ada.id);
        // Each stage says it is working on the message and then that it is done.
        expect(statuses.filter(([, , status]) => status === 'success').map(([, stage]) => stage)).toEqual([
          'ingest',
          'entities',
          'facts',
          'triage',
        ]);
        expect(support.tasks).toHaveLength(1);
        // The facts stage stores what it read in the space's memory, which the script lists in its services.
        const memory = yield* MemoryService.MemoryService;
        expect((yield* memory.query(MemoryQuery.facts())).length).toBeGreaterThan(0);
        expect(
          (yield* Database.query(Filter.type(Person.Person)).run).map((person) => person.emails?.[0]?.value),
        ).toEqual(['ada@lumen.example']);

        // A second run reads only what arrived since: the first message is not filed again.
        const ben = message('ben@lumen.example', 'Can you add a seat to our plan?');
        yield* Feed.append(feed, [ben]);
        yield* Database.flush({ indexes: true });
        const second = yield* run(SUPPORT_INBOX, { cursor: Ref.make(cursor) });
        expect(second.error).toBeUndefined();
        expect(new Set(takeItems().map(([item]) => item))).toEqual(new Set([ben.id]));
        expect(support.tasks).toHaveLength(2);
        expect(cursor.max).toBeDefined();
        expect(cursor.lastTick).toBeDefined();
      },
      Effect.provide(
        testLayer(
          [
            Cursor.Cursor,
            Feed.Feed,
            Mailbox,
            Message.Message,
            Organization.Organization,
            Person.Person,
            Task.Task,
            TaskSet.TaskSet,
          ],
          OperationHandlerSet.make(),
          { ...SCRIPT_MODULES, '@dxos/pipeline-support': () => import('@dxos/pipeline-support') },
        ),
      ),
    ),
  );

  const summaries: string[] = [];
  it.effect(
    'files contacts, summaries and tasks for the new mail only, calling the model once per new message',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        const mailbox = yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(mailbox) }));
        yield* registerOperations(addSummaryOperation(summaries));
        yield* Feed.append(feed, [
          message('ada@lumen.example', 'Can you send the deck?'),
          message('ben@lumen.example', 'Are we on for Tuesday?'),
        ]);
        yield* Database.flush({ indexes: true });

        modelCalls.splice(0);
        const first = yield* run(INBOX_DIGEST, { cursor: Ref.make(cursor) });
        expect(first.error).toBeUndefined();
        // One summary and one task call per message, each its own conversation.
        expect(modelCalls.toSorted()).toEqual(['summary', 'summary', 'tasks', 'tasks']);
        expect(summaries).toHaveLength(2);
        const [taskSet] = yield* Database.query(Filter.type(TaskSet.TaskSet)).run;
        expect(taskSet.tasks).toHaveLength(2);

        // A second run reads only the message that arrived since: the model sees nothing twice.
        yield* Feed.append(feed, [message('cy@lumen.example', 'Please review the contract.')]);
        yield* Database.flush({ indexes: true });
        modelCalls.splice(0);
        const second = yield* run(INBOX_DIGEST, { cursor: Ref.make(cursor) });
        expect(second.error).toBeUndefined();
        expect(second.output).toContain('read 1 new messages');
        expect(modelCalls.toSorted()).toEqual(['summary', 'tasks']);
        expect(taskSet.tasks).toHaveLength(3);
      },
      Effect.provide(
        testLayer(
          [
            Cursor.Cursor,
            Feed.Feed,
            Mailbox,
            Message.Message,
            Organization.Organization,
            Person.Person,
            Task.Task,
            TaskSet.TaskSet,
          ],
          addSummaryOperation(summaries),
        ),
      ),
    ),
  );

  it.effect("resolves another plugin's operation with Database.resolve and invokes it", () => {
    const calls: unknown[] = [];
    return Effect.gen(function* () {
      const result = yield* run(RESOLVE, { key: 'dxn:com.example.operation.double' });
      expect(result.error).toBeUndefined();
      expect(calls).toEqual([{ value: 21 }]);
      expect(result.output).toBe('42');
    }).pipe(Effect.provide(testLayer([], OperationHandlerSet.make(makeDouble(calls)))));
  });

  it.effect("imports the app's built-in type and operation by DXN, and creates and invokes with them", () => {
    const calls: unknown[] = [];
    return Effect.gen(function* () {
      const { db } = yield* Database.Service;
      db.registry.add([Operation.serialize(makeDouble(calls))]);
      const result = yield* run(`
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Obj } from '@dxos/echo';
import Contact from 'dxn:com.example.type.contact' with { type: 'dx-type' };
import Double from 'dxn:com.example.operation.double' with { type: 'dx-operation' };

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.imports') },
  input: Schema.Struct({}),
  output: Schema.Struct({ contacts: Schema.Number, doubled: Schema.Number }),
  services: [Database.Service],
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      yield* Database.add(Obj.make(Contact, { email: 'ada@example.com', count: 0 }));
      const contacts = yield* Database.query(Filter.type(Contact)).run;
      const { value } = yield* Operation.invoke(Double, { value: 21 }, { spaceId: yield* Database.spaceId });
      return { contacts: contacts.length, doubled: value };
    }),
  ),
);
`);
      expect(result.error).toBeUndefined();
      expect(calls).toEqual([{ value: 21 }]);
      expect(result.output).toContain('"doubled": 42');
      expect(yield* Database.query(Filter.type(Contact)).run).toHaveLength(1);
    }).pipe(Effect.provide(testLayer([Contact], OperationHandlerSet.make(makeDouble(calls)))));
  });

  it.effect(
    'fails the script when Database.resolve finds no operation or object by the key',
    Effect.fnUntraced(
      function* () {
        const result = yield* run(RESOLVE, { key: 'dxn:com.example.operation.missing' });
        expect(result.error).toMatch(/com\.example\.operation\.missing/);
      },
      Effect.provide(testLayer([], OperationHandlerSet.make(makeDouble([])))),
    ),
  );

  it.effect(
    'a pipeline is created as a draft, tested over its feed, and deployed by switching its trigger on',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        const mailbox = yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        yield* Database.add(Obj.make(Sheet, { name: COUNT_EMAILS_SHEET }));
        yield* registerOperations(sheetOperations(pipelineCells));
        yield* Feed.append(feed, [message('ada@lumen.example'), message('eli@gmail.com')]);
        yield* Database.flush({ indexes: true });

        yield* Operation.invoke(
          CreatePipeline,
          { name: 'Email counts by company', source: Ref.make(mailbox), description: 'Count email by company.' },
          { on: 'local' },
        );
        const [routine] = yield* Database.query(Filter.type(Routine.Routine)).run;
        const [script] = yield* Database.query(Filter.type(Script.Script)).run;
        const trigger = yield* Database.load(routine.triggers[0]);
        expect(routine.description).toBe('Count email by company.');
        expect(Routine.runnableRef(routine)?.uri).toBe(Ref.make(script).uri);
        expect(trigger.enabled).toBe(false);
        expect((yield* Database.load(script.source)).content).toBe('');
        // The routine owns its position in the feed, and its trigger hands it to the script as the `cursor` input.
        const cursor = routine.cursor ? yield* Database.load(routine.cursor) : undefined;
        expect(cursor?.spec).toMatchObject({ kind: 'feed' });
        expect(cursor?.spec.source.uri).toBe(Ref.make(feed).uri);
        expect(cursor?.spec.target.uri).toBe(Ref.make(routine).uri);
        const bound = trigger.input?.cursor;
        expect(Ref.isRef(bound) ? bound.uri : undefined).toBe(cursor ? Ref.make(cursor).uri : undefined);
        // The event the trigger passed before it had an input still reaches the script.
        expect(trigger.input?.event).toBe('{{event}}');

        yield* Operation.invoke(WriteScript, { script: Ref.make(script), source: COUNT_COMPANIES }, { on: 'local' });
        takeStages();
        const result = yield* Operation.invoke(TestPipeline, { routine: Ref.make(routine) }, { on: 'local' });
        expect(result.error).toBeUndefined();
        expect(takeStages()).toEqual([
          ['company', 2, 2],
          ['skip-free-mail', 2, 1],
          ['sink', 1, 1],
        ]);
        // The answer carries the stages too, so an agent can tell a run that wrote nothing from one that ran no stage.
        expect(result.stages).toEqual([
          { id: 'company', kind: 'map', received: 2, passed: 2 },
          { id: 'skip-free-mail', kind: 'filter', received: 2, passed: 1 },
          { id: 'sink', kind: 'sink', received: 1, passed: 1 },
        ]);
        expect(pipelineCells).toMatchObject({ A2: 'lumen.example', B2: 1 });
        // Testing does not deploy: the trigger stays off until someone asks.
        expect(trigger.enabled).toBe(false);

        const deployed = yield* Operation.invoke(DeployPipeline, { routine: Ref.make(routine) }, { on: 'local' });
        expect(deployed).toEqual({ deployed: true });
        expect(trigger.enabled).toBe(true);
        yield* Operation.invoke(DeployPipeline, { routine: Ref.make(routine), enabled: false }, { on: 'local' });
        expect(trigger.enabled).toBe(false);

        // On EDGE too deploying publishes nothing: a trigger an earlier deploy left on a published function runs the
        // Script again, which EDGE reads on every run.
        const published = yield* Database.add(
          Operation.serialize(
            Operation.make({
              meta: { key: DXN.make('com.example.operation.emailCounts'), name: 'Email counts' },
              input: Schema.Void,
              output: Schema.Void,
            }),
          ),
        );
        Obj.update(published, (published) => {
          published.source = Ref.make(script);
        });
        Obj.update(trigger, (trigger) => {
          trigger.remote = true;
          trigger.runnable = Ref.make(published);
        });
        yield* Operation.invoke(DeployPipeline, { routine: Ref.make(routine) }, { on: 'local' });
        expect(trigger.enabled).toBe(true);
        expect(trigger.remote).toBe(true);
        expect(trigger.runnable?.uri).toBe(Ref.make(script).uri);
      },
      Effect.provide(
        testLayer(
          [
            Feed.Feed,
            Mailbox,
            Message.Message,
            Sheet,
            Cursor.Cursor,
            Routine.Routine,
            Script.Script,
            Trigger.Trigger,
            Text.Text,
            Operation.PersistentOperation,
          ],
          OperationHandlerSet.merge(sheetOperations(pipelineCells), ScriptHandlers),
        ),
      ),
    ),
  );

  it.effect(
    'a test reads the items past the pipeline position, and one from the start reads them all again',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        const mailbox = yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        yield* Database.add(TaskSet.make({ name: FILE_FOLLOW_UPS_LIST }));
        yield* Feed.append(feed, [message('ada@example.com', 'Can you resend the invoice?')]);
        yield* Database.flush({ indexes: true });
        yield* Operation.invoke(CreatePipeline, { name: 'Follow-ups', source: Ref.make(mailbox) }, { on: 'local' });
        const [routine] = yield* Database.query(Filter.type(Routine.Routine)).run;
        const [script] = yield* Database.query(Filter.type(Script.Script)).run;
        yield* Operation.invoke(WriteScript, { script: Ref.make(script), source: FILE_FOLLOW_UPS }, { on: 'local' });

        const test = (fromStart?: boolean) =>
          Operation.invoke(TestPipeline, { routine: Ref.make(routine), fromStart }, { on: 'local' }).pipe(
            Effect.map(({ stages }) => stages.map(({ id, received }) => [id, received])),
          );
        expect((yield* test())[0]).toEqual(['asks-a-question', 1]);
        expect((yield* test())[0]).toEqual(['asks-a-question', 0]);
        // From the start the message is read again, and the follow-up it already filed is not filed twice.
        expect(yield* test(true)).toEqual([
          ['asks-a-question', 1],
          ['not-filed', 1],
          [FILE_FOLLOW_UPS_LIST, 0],
        ]);
      },
      Effect.provide(
        testLayer(
          [
            Cursor.Cursor,
            Feed.Feed,
            Mailbox,
            Message.Message,
            Task.Task,
            TaskSet.TaskSet,
            Routine.Routine,
            Script.Script,
            Trigger.Trigger,
            Text.Text,
          ],
          ScriptHandlers,
        ),
      ),
    ),
  );

  const convertedCells: Record<string, string | number> = {};
  it.effect(
    'a routine that runs a script on a feed becomes a pipeline in place, keeping the routine, its script and its trigger',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        const mailbox = yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        yield* Database.add(Obj.make(Sheet, { name: COUNT_EMAILS_SHEET }));
        yield* registerOperations(sheetOperations(convertedCells));
        yield* Feed.append(feed, [message('ada@lumen.example'), message('eli@gmail.com')]);
        yield* Database.flush({ indexes: true });

        const { script: scriptUri } = yield* Operation.invoke(
          WriteScript,
          { source: COUNT_COMPANIES },
          { on: 'local' },
        );
        const [script] = yield* Database.query(Filter.type(Script.Script)).run;
        yield* Operation.invoke(
          AutomateScript,
          { script: Ref.make(script), source: Ref.make(mailbox) },
          { on: 'local' },
        );
        const [routine] = yield* Database.query(Filter.type(Routine.Routine)).run;
        const trigger = yield* Database.load(routine.triggers[0]);
        expect(trigger.spec?.kind).toBe('subscription');
        // A routine that is not a pipeline has no pipeline test.
        expect(routine.pipeline).toBeUndefined();

        const converted = yield* Operation.invoke(ConvertToPipeline, { routine: Ref.make(routine) }, { on: 'local' });
        expect(converted).toEqual({ routine: Obj.getURI(routine), script: scriptUri });
        expect(routine.pipeline).toBe(true);
        expect(routine.cursor).toBeDefined();
        expect(yield* Database.query(Filter.type(Routine.Routine)).run).toHaveLength(1);
        expect(yield* Database.query(Filter.type(Script.Script)).run).toHaveLength(1);
        expect(yield* Database.query(Filter.type(Trigger.Trigger)).run).toHaveLength(1);
        // The same trigger, now on the feed the subscription watched, and still switched on.
        expect(routine.triggers.map((ref) => ref.uri)).toEqual([Ref.make(trigger).uri]);
        expect(feedOf(trigger)).toEqual([Ref.make(feed).uri, Trigger.MAX_FEED_BATCH_SIZE]);
        expect(trigger.enabled).toBe(true);
        expect((yield* Database.load(script.source)).content).toBe(COUNT_COMPANIES);

        const result = yield* Operation.invoke(TestPipeline, { routine: Ref.make(routine) }, { on: 'local' });
        expect(result.error).toBeUndefined();
        expect(result.stages.map((stage) => stage.id)).toEqual(['company', 'skip-free-mail', 'sink']);
        expect(convertedCells).toMatchObject({ A2: 'lumen.example', B2: 1 });

        // Converting a pipeline again changes nothing.
        yield* Operation.invoke(ConvertToPipeline, { routine: Ref.make(routine) }, { on: 'local' });
        expect(yield* Database.query(Filter.type(Trigger.Trigger)).run).toHaveLength(1);
        expect(trigger.spec?.kind).toBe('feed');
      },
      Effect.provide(
        testLayer(
          [
            Cursor.Cursor,
            Feed.Feed,
            Mailbox,
            Message.Message,
            Sheet,
            Routine.Routine,
            Script.Script,
            Trigger.Trigger,
            Text.Text,
          ],
          OperationHandlerSet.merge(sheetOperations(convertedCells), ScriptHandlers),
        ),
      ),
    ),
  );

  it.effect(
    'a routine with no trigger is converted with the feed it is given, and its new trigger starts switched off',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        const script = yield* Database.add(Script.make({ name: 'Count' }));
        const routine = yield* Database.add(
          Routine.make({ name: 'Count', spec: { kind: 'runnable', runnable: Ref.make(script) } }),
        );
        // No trigger names a feed, so the caller has to.
        const missing = yield* Operation.invoke(
          ConvertToPipeline,
          { routine: Ref.make(routine) },
          { on: 'local' },
        ).pipe(Effect.exit);
        expect(Exit.isFailure(missing)).toBe(true);
        expect(routine.pipeline).toBeUndefined();

        yield* Operation.invoke(
          ConvertToPipeline,
          { routine: Ref.make(routine), source: Ref.make(feed) },
          { on: 'local' },
        );
        expect(routine.pipeline).toBe(true);
        const trigger = yield* Database.load(routine.triggers[0]);
        expect(feedOf(trigger)).toEqual([Ref.make(feed).uri, Trigger.MAX_FEED_BATCH_SIZE]);
        expect(trigger.enabled).toBe(false);
        expect(trigger.runnable?.uri).toBe(Ref.make(script).uri);
      },
      Effect.provide(
        testLayer(
          [Cursor.Cursor, Feed.Feed, Routine.Routine, Script.Script, Trigger.Trigger, Text.Text],
          ScriptHandlers,
        ),
      ),
    ),
  );

  it('lists each required module once', () => {
    expect(ModuleRunner.requiredModules(`require("a"); require('b'); require("a");`)).toEqual(['a', 'b']);
  });

  it.effect(
    'loads a dynamic import from the module table',
    Effect.fnUntraced(function* () {
      const result = yield* run(`
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.dynamicImport') },
  input: Schema.Struct({}),
  output: Schema.String,
}).pipe(
  Operation.withHandler(() =>
    Effect.promise(() => import('effect/Effect')).pipe(Effect.map((module) => typeof module.succeed)),
  ),
);
`);
      expect(result.error).toBeUndefined();
      expect(result.output).toBe('function');
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'refuses a dynamic import outside the allowed set',
    Effect.fnUntraced(function* () {
      const result = yield* run(`export default () => import('node:fs');`);
      expect(result.error).toMatch(/cannot import 'node:fs'/);
    }, Effect.provide(testLayer())),
  );

  it.effect(
    'reads `import(` inside a string as text',
    Effect.fnUntraced(function* () {
      const result = yield* run(`
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.importText') },
  input: Schema.Struct({}),
  output: Schema.Void,
}).pipe(Operation.withHandler(() => Effect.sync(() => console.log('import('))));
`);
      expect(result.error).toBeUndefined();
      expect(result.output).toBe('import(');
    }, Effect.provide(testLayer())),
  );

  it('does not read a method named require as an import', () => {
    expect(ModuleRunner.requiredModules(`labels.require("label"); require("a");`)).toEqual(['a']);
  });
});
