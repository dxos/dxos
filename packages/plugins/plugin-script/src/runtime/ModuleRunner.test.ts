//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { build } from 'esbuild-wasm';
import { expect } from 'vitest';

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
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database, DXN, Feed, Obj, Ref, Type } from '@dxos/echo';
import { Message, Task, TaskSet } from '@dxos/types';

import { COUNT_EMAILS, COUNT_EMAILS_SHEET, FILE_FOLLOW_UPS, FILE_FOLLOW_UPS_LIST } from '../skills/examples/index.ts';
import * as ModuleRunner from './ModuleRunner.ts';
import { SCRIPT_MODULES } from './modules.ts';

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
      meta: { key: DXN.make('org.dxos.operation.sheet.getRange') },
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
      meta: { key: DXN.make('org.dxos.operation.sheet.setRange') },
      input: Schema.Any,
      output: Schema.Void,
    }).pipe(Operation.withHandler((input) => Effect.sync(() => void Object.assign(cells, input.cells)))),
  );

const message = (email: string, text = 'Hi') =>
  Message.make({ created: new Date().toISOString(), sender: { email }, blocks: [{ _tag: 'text', text }] });

const Contact = Type.makeObject(DXN.make('com.example.type.contact', '0.1.0'))(
  Schema.Struct({ email: Schema.String, count: Schema.Number }),
);

const transpile = ModuleRunner.makeTranspile(build);

/** The runner over the test database and handler set, as the app's per-space service provider builds it. */
const runnerLayer = Layer.effect(
  ScriptRunner.Service,
  Effect.gen(function* () {
    const context = yield* Effect.context<Database.Service>();
    const operations = yield* OperationHandlerSet.OperationHandlerProvider;
    return ModuleRunner.make({ modules: SCRIPT_MODULES, transpile, context, operations });
  }),
);

/** A local runtime whose script backend is the module runner: what `Operation.invoke` of a script reaches in the app. */
const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerSet.make()) =>
  ProcessOperationInvoker.layer.pipe(
    Layer.provideMerge(UnifiedProcessManager.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(RemoteProcessManager.layerNoop),
    Layer.provideMerge(RemoteTraceMonitor.layerNoop),
    Layer.provide(ServiceBroker.layerRequirements(ScriptRunner.Service)),
    Layer.provide(runnerLayer),
    Layer.provide(KeyValueStore.layerMemory),
    Layer.provideMerge(OperationHandlerSet.provide(handlers)),
    Layer.provideMerge(Registry.layer),
    Layer.provide(Trace.layerNoop),
    Layer.provideMerge(TestDatabaseLayer({ types })),
  );

/** Runs `code` as a TypeScript module script, invoked like any other operation. */
const run = (code: string, input?: unknown) =>
  Operation.invoke(
    Operation.makeScript({
      meta: { key: DXN.make('com.example.operation.script.test') },
      source: Operation.inlineScript(code),
    }),
    input,
    { on: 'local' },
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

/** An operation of the app's, with no stored record: the host finds it for a script in the process's handler set. */
const Shout = Operation.make({
  meta: { key: DXN.make('com.example.operation.shout'), name: 'Shout' },
  input: Schema.Struct({ text: Schema.String }),
  output: Schema.String,
});

const ShoutHandler = Shout.pipe(Operation.withHandler(({ text }) => Effect.succeed(text.toUpperCase())));

const BY_KEY = `
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/echo';

const Shout = Operation.make({
  meta: { key: DXN.make('com.example.operation.shout') },
  input: Schema.Any,
  output: Schema.Any,
});

export default Operation.make({
  meta: { key: DXN.make('com.example.operation.script.byKey') },
  input: Schema.Struct({}),
  output: Schema.String,
}).pipe(Operation.withHandler(() => Operation.invoke(Shout, { text: 'hi' })));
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
    "invokes an app operation it names by key, which the host runs from the process's handlers",
    Effect.fnUntraced(
      function* () {
        const result = yield* run(BY_KEY);
        expect(result.error).toBeUndefined();
        expect(result.output).toBe('HI');
      },
      Effect.provide(testLayer([], OperationHandlerSet.make(ShoutHandler))),
    ),
  );

  const cells: Record<string, string | number> = {};
  it.effect(
    "counts each sender with the email pipeline's stats stage, and the next run adds only the new mail",
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        yield* Database.add(Obj.make(Sheet, { name: COUNT_EMAILS_SHEET }));
        yield* Feed.append(feed, [message('ada@example.com'), message('ben@example.com'), message('ada@example.com')]);
        yield* Database.flush({ indexes: true });

        const first = yield* run(COUNT_EMAILS);
        expect(first.error).toBeUndefined();
        expect(cells).toMatchObject({ A2: 'ada@example.com', B2: 2, A3: 'ben@example.com', B3: 1 });

        yield* Feed.append(feed, [message('ben@example.com'), message('cy@example.com')]);
        yield* Database.flush({ indexes: true });
        const second = yield* run(COUNT_EMAILS);
        expect(second.error).toBeUndefined();
        expect(second.output).toContain('counted 2 new messages');
        expect(cells).toMatchObject({ B2: 2, B3: 2, A4: 'cy@example.com', B4: 1 });
      },
      Effect.provide(testLayer([Feed.Feed, Mailbox, Message.Message, Sheet], sheetOperations(cells))),
    ),
  );

  it.effect(
    'files a task for each new message that asks a question, and the next run files only the new ones',
    Effect.fnUntraced(
      function* () {
        const feed = yield* Database.add(Feed.make());
        yield* Database.add(Obj.make(Mailbox, { feed: Ref.make(feed) }));
        const followUps = yield* Database.add(TaskSet.make({ name: FILE_FOLLOW_UPS_LIST }));
        yield* Feed.append(feed, [
          message('ada@example.com', 'Can you resend the invoice?'),
          message('ben@example.com', 'Thanks, all sorted.'),
        ]);
        yield* Database.flush({ indexes: true });

        const first = yield* run(FILE_FOLLOW_UPS);
        expect(first.error).toBeUndefined();
        expect(followUps.tasks.map((ref) => ref.peek()?.title)).toEqual(['Reply to ada@example.com']);

        yield* Feed.append(feed, [message('cy@example.com', 'When is the next release?')]);
        yield* Database.flush({ indexes: true });
        const second = yield* run(FILE_FOLLOW_UPS);
        expect(second.error).toBeUndefined();
        expect(second.output).toContain('filed 1 follow-ups');
        expect(followUps.tasks).toHaveLength(2);
      },
      Effect.provide(testLayer([Feed.Feed, Mailbox, Message.Message, Task.Task, TaskSet.TaskSet])),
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
