//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { describe, expect, onTestFinished, test } from 'vitest';

import { callTool } from '@dxos/ai';
import { ServiceRuntime } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import { ContentBlock } from '@dxos/types';

import { EffectDialect } from './dialect-effect.ts';
import { PlainDialect } from './dialect-plain.ts';
import type { Dialect, LookupOperation as FindOperation, SandboxOperation } from './Dialect.ts';
import { EVAL_TOOL_NAME, STATE_TRAILER, makeEvalToolkit } from './eval-tool.ts';
import type * as Sandbox from './Sandbox.ts';
import * as CodeModeSkill from './skill/CodeModeSkill.ts';
import { makeProcessManager } from './testing/process-manager.ts';
import * as WorkerSandbox from './WorkerSandbox.ts';

/** What the code printed, without the trailer every result the model reads ends with. */
const untrailed = (text: string): string => text.replace(`\n\n${STATE_TRAILER}`, '');

const TASK_TYPENAME = 'com.example.type.task';
const PERSON_TYPENAME = 'com.example.type.person';

/** The versioned DXNs the Effect dialect resolves the types by. */
const TASK_DXN = String(DXN.make(TASK_TYPENAME, '0.1.0'));
const PERSON_DXN = String(DXN.make(PERSON_TYPENAME, '0.1.0'));

/** Declared on `Person`, so a printed person names it: the worker rebuilds types without it unless it is carried. */
const PEOPLE_SKILL = 'com.example.skill.people';

class Person extends Type.makeObject<Person>(DXN.make(PERSON_TYPENAME, '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
  }).pipe(Skill.SkillsAnnotation.set([PEOPLE_SKILL])),
) {}

class Task extends Type.makeObject<Task>(DXN.make(TASK_TYPENAME, '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    status: Schema.String,
    priority: Schema.optional(Schema.Number),
    owner: Schema.optional(Ref.Ref(Person)),
  }),
) {}

/**
 * The worker runs the BUILT entry, not the source beside it: it imports `@dxos/echo-client` to be
 * an ECHO client of its own, which is far past what Node's type stripping can load.
 */
const BUILT_ENTRY = new URL('../dist/lib/WorkerSandboxEntry.mjs', import.meta.url);

/**
 * A record keyed by a pattern: its JSON schema carries a non-empty `patternProperties` key, which the
 * worker's JSON-schema round trip cannot rebuild. Composer registers types like it.
 */
class Tagged extends Type.makeObject<Tagged>(DXN.make('com.example.type.tagged', '0.1.0'))(
  Schema.Struct({ tags: Schema.Record(Schema.String.check(Schema.isPattern(/^[a-z]+$/u)), Schema.String) }),
) {}

const Score = Operation.make({
  meta: { key: DXN.make('com.example.operation.score'), name: 'Score' },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Number,
});

/** The DXN the Effect dialect resolves the operation by. */
const SCORE_KEY = String(Score.meta.key);

/**
 * Takes an object as `AddObject` does, filing a detached one, and reports what arrived: whether it
 * was stored, the status it had, and the owner its reference resolved to.
 */
const File = Operation.make({
  meta: { key: DXN.make('com.example.operation.file'), name: 'File' },
  input: Schema.Struct({ object: Obj.Unknown, owner: Schema.optional(Ref.Ref(Person)) }),
  output: Schema.Struct({ received: Schema.String, object: Obj.Unknown }),
});

const FILE_KEY = String(File.meta.key);

/** Removes the objects it is given and answers with them, as `RemoveObjects` does for its undo. */
const Discard = Operation.make({
  meta: { key: DXN.make('com.example.operation.discard'), name: 'Discard' },
  input: Schema.Struct({ objects: Schema.Array(Obj.Unknown) }),
  output: Schema.Struct({ objects: Schema.Array(Obj.Unknown) }),
});

const DISCARD_KEY = String(Discard.meta.key);

/** Stands in for a skill-bound tool. Its handler stays here, which is the point of the call home. */
const scored: string[] = [];
const ScoreOperation: SandboxOperation = {
  name: 'score',
  description: 'Scores a title',
  parameters: {},
  // Its definition, so the Effect dialect has a definition to resolve; the worker gets a stand-in for it.
  definition: Score,
  invoke: (input: unknown) =>
    Effect.sync(() => {
      const { title } = Schema.decodeUnknownSync(Score.input)(input);
      scored.push(title);
      return title.length;
    }),
};

const FileOperation: SandboxOperation = {
  name: 'file',
  description: 'Files an object',
  parameters: {},
  definition: File,
  // Reached only through `Operation.invoke`, which runs the definition rather than the tool.
  invoke: () => Effect.die(new Error('not used')),
};

const DiscardOperation: SandboxOperation = {
  name: 'discard',
  description: 'Removes objects',
  parameters: {},
  definition: Discard,
  invoke: () => Effect.die(new Error('not used')),
};

const Lookup = Operation.make({
  meta: { key: DXN.make('com.example.operation.lookup'), name: 'Lookup' },
  input: Schema.Struct({ id: Schema.String }),
  output: Schema.Struct({ object: Schema.Struct({ id: Schema.String }) }),
});

/** Answers with an object's JSON wrapped as `{ object }`, as an operation that made or found one does. */
const LookupOperation: SandboxOperation = {
  name: 'lookup',
  description: 'Looks an object up by id',
  parameters: {},
  definition: Lookup,
  invoke: (input: unknown) => Effect.sync(() => ({ object: Schema.decodeUnknownSync(Lookup.input)(input) })),
};

/** Bound to no skill when the evaluation begins: reachable only through `lookupOperation`, as a just-enabled skill's. */
const Late = Operation.make({
  meta: { key: DXN.make('com.example.operation.late'), name: 'Late' },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Number,
});

const LATE_KEY = String(Late.meta.key);

/** The producer's lookup, which re-reads the conversation's skills; here it knows `Late` alone. */
const lookupLate: FindOperation = (key) =>
  Effect.succeed(key.replace(/^dxn:/, '') === LATE_KEY.replace(/^dxn:/, '') ? Late : undefined);

/** Stands in for an MCP server's tool: no operation backs it, so the worker must not resolve one for it. */
const WeatherTool: SandboxOperation = {
  name: 'get_weather',
  description: 'Returns the current weather for a city.',
  parameters: { type: 'object', properties: { city: { type: 'string' } } },
  invoke: (input: unknown) =>
    Effect.sync(() => `Sunny in ${Schema.decodeUnknownSync(Schema.Struct({ city: Schema.String }))(input).city}`),
};

/**
 * The turn's `Operation.Service`, which `Operation.invoke` from the worker runs through on the host
 * just as the Effect dialect's calls do in-process. Like the real invoker it hands values through
 * undecoded: decoding a live object against `Obj.Unknown` yields a copy, not the object.
 */
const hostOperations = (db: Database.Database): Operation.OperationService => {
  const handlers: Record<string, (input: unknown) => Effect.Effect<unknown>> = {
    [SCORE_KEY]: (input) =>
      Schema.decodeUnknownEffect(Score.input)(input).pipe(
        Effect.map(({ title }) => {
          scored.push(title);
          return title.length;
        }),
        Effect.orDie,
      ),
    [FILE_KEY]: (input) => {
      if (!Schema.is(File.input)(input)) {
        return Effect.die(new Error('File: bad input'));
      }
      const { object, owner } = input;
      const stored = Obj.getDatabase(object) !== undefined;
      const filed = stored ? object : db.add(object);
      return Effect.promise(async () => (owner === undefined ? undefined : await owner.load())).pipe(
        Effect.map((person) => ({
          received: [
            stored ? 'stored' : 'detached',
            Obj.getTypename(filed),
            Schema.decodeUnknownSync(Schema.Struct({ status: Schema.String }))(Obj.toJSON(filed)).status,
            ...(person === undefined ? [] : [`owner ${person.name}`]),
          ].join(' '),
          object: filed,
        })),
      );
    },
  };
  handlers[DISCARD_KEY] = (input) => {
    if (!Schema.is(Discard.input)(input)) {
      return Effect.die(new Error('Discard: bad input'));
    }
    input.objects.forEach((object) => db.remove(object));
    // Held until the removal has reached the worker's replica, where a removed object no longer loads by default.
    return Effect.promise(() => db.flush()).pipe(
      Effect.andThen(Effect.sleep('500 millis')),
      Effect.as({ objects: input.objects }),
    );
  };
  handlers[LATE_KEY] = (input) =>
    Schema.decodeUnknownEffect(Late.input)(input).pipe(
      Effect.map(({ title }) => title.length * 2),
      Effect.orDie,
    );
  const run = (key: string, input: unknown) => handlers[key]?.(input) ?? Effect.die(new Error(`No handler: ${key}`));
  return {
    invoke: (op, ...[input]) =>
      run(String(op.meta.key), input).pipe(
        Effect.flatMap((output) =>
          Schema.is(op.output)(output) ? Effect.succeed(output) : Effect.die(new Error('Unexpected output.')),
        ),
      ),
    schedule: () => Effect.die(new Error('not used')),
    invokePromise: () => Promise.resolve({ error: new Error('not used') }),
  };
};

/** A contract the code in the worker holds no definition of: it finds the providers by key and calls them by name. */
const VideoGenerator = Service.make('com.example.service.videoGenerator', {
  version: '0.1.0',
  metadata: { pricePerSecond: Schema.Number },
  methods: {
    generate: {
      payload: Schema.Struct({ prompt: Schema.String, duration: Schema.Number }),
      success: Schema.Struct({ url: Schema.String }),
    },
  },
  properties: {},
  events: {},
});

const generatorProvider = (id: string, pricePerSecond: number) =>
  Service.provide(VideoGenerator, {
    id,
    lifecycle: 'application',
    metadata: { pricePerSecond },
    make: () =>
      Layer.succeed(VideoGenerator, {
        generate: ({ prompt, duration }) => Effect.succeed({ url: `${id}://${duration}s/${prompt.length}` }),
      }),
  });

/** A registry of one weather API whose method is named as an OpenAPI operation without an id is. */
const weatherRegistry: ServiceRegistry.ServiceRegistry = (() => {
  const info = ServiceRegistry.listing({
    registry: 'weather.test',
    name: 'forecast',
    methods: ['GET /forecast.{format}', 'alerts'],
    metadata: { title: 'Weather forecast', description: 'Daily weather by city.', source: 'weather.test', cost: 0 },
  });
  return {
    id: 'weather.test',
    name: 'Weather',
    size: Effect.succeed({ count: 1, exact: true }),
    search: (request) =>
      Effect.succeed(
        (request.key === undefined || request.key === info.key) &&
          ServiceRegistry.matches(request.text, [info.key, 'weather forecast'])
          ? [info]
          : [],
      ),
    resolve: (listing) =>
      Effect.succeed(
        ServiceRegistry.client(listing, (method, payload) =>
          method === 'alerts'
            ? Effect.fail('The station is offline.')
            : Effect.succeed({ method, payload, sky: 'clear' }),
        ),
      ),
  };
})();

describe('worker sandbox', () => {
  test('reads and writes the host database from another thread', async () => {
    const { db, run } = await setup();
    db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    db.add(Obj.make(Task, { title: 'Ship the release', status: 'done' }));
    await db.flush();

    // A mutator, not a patch: the worker holds its own ECHO client, so these are live objects and
    // `update` is the ordinary one — nothing about this code knows it is running off-thread.
    const output = await run(`
      const tasks = await query('${TASK_TYPENAME}', { status: 'open' });
      for (const task of tasks) {
        update(task, (task) => { task.priority = task.title.length; });
      }
      await flush();
      print('updated:', tasks.length);
    `);
    expect(output).toEqual('updated: 1');

    // Read back on the host: the worker's writes landed on the host's own objects.
    const tasks = await db.query(Filter.type(Task)).run();
    expect(tasks.map((task) => [task.title, task.priority])).toEqual([
      ['Write the docs', 14],
      ['Ship the release', undefined],
    ]);
  }, 60_000);

  test('creates an object and invokes a skill operation from inside the worker', async () => {
    const { db, run } = await setup();
    scored.length = 0;

    const output = await run(`
      const task = await make('${TASK_TYPENAME}', { title: 'Review the PR', status: 'open' });
      await add(task);
      await flush();
      print('scored:', await ops.score({ title: task.title }));
    `);
    expect(output).toEqual('scored: 13');
    // The handler ran HERE, not in the worker.
    expect(scored).toEqual(['Review the PR']);

    const tasks = await db.query(Filter.type(Task)).run();
    expect(tasks.map((task) => task.title)).toEqual(['Review the PR']);
  }, 60_000);

  test('runs even when a registered type cannot be rebuilt in the worker', async () => {
    const { db, runWith } = await setup();
    db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    await db.flush();
    // `Tagged` is registered on the host but cannot cross; every other type must still be usable.
    const output = await runWith(
      EffectDialect,
      `
      const tasks = yield* Database.query(Filter.type((yield* Database.resolve('${TASK_DXN}')))).run;
      yield* print('tasks', tasks.length, 'tagged', (yield* Effect.result(Database.resolve('dxn:com.example.type.tagged:0.1.0')))._tag);
    `,
    );
    expect(output).toEqual('tasks 1 tagged Failure');
  }, 60_000);

  test('a file printed in the worker reaches the model as a file block', async () => {
    const { call } = await setup();
    const url = `data:application/pdf;base64,${Buffer.from('%PDF-1.4').toString('base64')}`;
    const file = `{ _tag: 'file', url: '${url}', name: 'a.pdf', mediaType: 'application/pdf' }`;
    for (const [dialect, code] of [
      [PlainDialect, `print({ _tag: '~@dxos/types/ContentBlock.ContentBlockResult', content: [${file}] });`],
      [EffectDialect, `yield* print('statement', ${file});`],
    ] as const) {
      const result = await call(dialect, code);
      expect(result.error).toBeUndefined();
      expect(ContentBlock.isContentBlockResult(result.result)).toBe(true);
      const content = ContentBlock.isContentBlockResult(result.result) ? result.result.content : [];
      expect(content[0]?._tag === 'text' && content[0].text).toContain('[file "a.pdf" (application/pdf): attached');
      expect(content[1]).toMatchObject({ _tag: 'file', url, name: 'a.pdf' });
    }
  }, 60_000);

  test('prints a live object as its card', async () => {
    const { db, run } = await setup();
    db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    await db.flush();

    const output = await run(`
      const [task] = await query('${TASK_TYPENAME}');
      print('task:', task);
    `);
    expect(output).toMatch(new RegExp(`^task: ${TASK_TYPENAME} \\w+`));
    expect(output).toContain('  title: "Write the docs"');
  }, 60_000);

  test('shows a returned live object when nothing was printed', async () => {
    const { db, run } = await setup();
    db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    await db.flush();

    const output = await run(`return await query('${TASK_TYPENAME}');`);
    expect(output).toContain('  title: "Write the docs"');
  }, 60_000);

  test('console output reaches the model, on both dialects', async () => {
    const { run, runWith } = await setup();
    expect(await run("console.log('one', 1); print('two'); console.error('three');")).toEqual('one 1\ntwo\nthree');
    expect(await runWith(EffectDialect, "console.log('one'); yield* print('two'); console.warn('three');")).toEqual(
      'one\ntwo\nthree',
    );
    expect(await run('const done = true;')).toMatch(/^No output: the code ran without error/);
  }, 60_000);

  test("describes an operation's output as the object it names", async () => {
    const { db, run } = await setup();
    const task = db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    await db.flush();

    // The operation answers with the id alone, so the title on the card comes from the stored object.
    const output = await run(`print(await describe(await ops.lookup({ id: '${task.id}' })));`);
    expect(output).toMatch(new RegExp(`^${TASK_TYPENAME} ${task.id}`));
    expect(output).toContain('  title: "Write the docs"');
  }, 60_000);

  test("finds a service by key, filters it by metadata and calls it through the process's broker", async () => {
    const { runWith } = await setup();
    const output = await runWith(
      EffectDialect,
      `
      const services = yield* ServiceBroker.list;
      const generators = yield* ServiceBroker.query(
        '${VideoGenerator.key}',
        Filter.props({ pricePerSecond: Filter.lte(0.03) }),
      );
      const cheapest = generators.toSorted((a, b) => a.metadata.pricePerSecond - b.metadata.pricePerSecond)[0];
      const generator = yield* cheapest;
      const clip = yield* generator.generate({ prompt: 'A paper boat on a pond', duration: 3 });
      const refused = yield* Effect.flip(generator.generate({ prompt: 3 }));
      yield* print(services.length, generators.map((found) => found.id).join(','), clip.url, refused._tag);
    `,
    );
    expect(output).toEqual('3 cheap,cheaper cheaper://3s/22 ServiceCallError');
  }, 60_000);

  test("searches the broker's registries and calls a registry listing by a method name with spaces and braces", async () => {
    const { runWith } = await setup();
    const output = await runWith(
      EffectDialect,
      `
      const found = yield* ServiceBroker.search({ text: 'weather', filter: Filter.props({ cost: Filter.lte(0) }) });
      yield* print(found.services.map((info) => info.key).join(','), found.errors.length);
      const [forecast] = yield* ServiceBroker.query(found.services[0].key);
      const client = yield* forecast;
      const answer = yield* client['GET /forecast.{format}']({ city: 'Victoria', format: 'json' });
      yield* print(forecast.host, JSON.stringify(answer));
      const refused = yield* Effect.flip(client.alerts(null));
      yield* print(refused._tag, refused.message);
      const none = yield* ServiceBroker.search({ text: 'weather', filter: Filter.props({ cost: Filter.gt(0) }) });
      yield* print(none.services.length);
    `,
    );
    expect(output).toEqual(
      [
        'weather.test/forecast 0',
        'weather.test {"method":"GET /forecast.{format}","payload":{"city":"Victoria","format":"json"},"sky":"clear"}',
        // The context is stated once, though the failure crossed from the host.
        'ServiceCallError The station is offline.: {"key":"weather.test/forecast","member":"alerts"}',
        '0',
      ].join('\n'),
    );
  }, 60_000);

  test('reports a throw in the worker as a failed tool call rather than failing the turn', async () => {
    const { run } = await setup();
    expect(await run("throw new Error('boom');")).toEqual('Error: boom');
  }, 60_000);

  test('reports a setup failure instead of waiting out the budget', async () => {
    const { sandbox, runtime } = await setup();
    // An unknown dialect fails in the worker BEFORE it can run anything. Without a report the host
    // would wait for the whole timeout and then blame one, so the message is the assertion.
    const { message } = await EffectEx.runPromise(
      sandbox
        .evaluate({
          code: 'print("unreachable");',
          dialect: { ...PlainDialect, name: 'no-such-dialect' },
          context: { runtime, operations: [], print: () => {} },
        })
        .pipe(Effect.flip),
    );
    expect(message).toContain('Unknown dialect: no-such-dialect');
    expect(message).not.toContain('killed');
  }, 60_000);

  test('reports a worker that dies before the channel exists', async () => {
    // The entry module is missing, so the thread dies while loading it and never connects. The
    // host is waiting on a handshake that will never come, which is a hang unless the dead worker
    // is watched from BEFORE the channel opens — and a hang here costs the caller its whole
    // budget and then blames a timeout it never hit. CI found this the hard way, by running the
    // suite without the package's own build.
    const { runWithEntry } = await setup();
    const output = await runWithEntry(
      new URL('../dist/lib/no-such-entry.mjs', import.meta.url),
      'print("unreachable");',
    );
    expect(output).toContain('The worker stopped without reporting a result');
  }, 60_000);

  describe('effect dialect', () => {
    test('queries, updates and links objects from another thread', async () => {
      const { db, runWith } = await setup();
      db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
      db.add(Obj.make(Task, { title: 'Ship the release', status: 'done' }));
      await db.flush();

      // The repo's own ECHO API, run on the worker's client: live objects, `Obj.update`, and a
      // reference made there that the host must resolve to the object the worker created.
      const output = await runWith(
        EffectDialect,
        `
        const tasks = yield* Database.query(Filter.type((yield* Database.resolve('${TASK_DXN}')), { status: 'open' })).run;
        const owner = yield* Database.add(Obj.make((yield* Database.resolve('${PERSON_DXN}')), { name: 'Ada' }));
        for (const task of tasks) {
          Obj.update(task, (task) => { task.priority = task.title.length; task.owner = Ref.make(owner); });
        }
        yield* Database.flush();
        yield* print('linked', tasks.length);
      `,
      );
      expect(output).toEqual('linked 1');

      const [task] = await db.query(Filter.type(Task, { status: 'open' })).run();
      expect(task.priority).toEqual('Write the docs'.length);
      expect((await task.owner?.load())?.name).toEqual('Ada');
    }, 60_000);

    test('a printed object names the skills its type declares, though the worker rebuilt the type', async () => {
      const { db, runWith } = await setup();
      const ada = db.add(Obj.make(Person, { name: 'Ada' }));
      await db.flush();

      const output = await runWith(
        EffectDialect,
        `yield* print((yield* Database.query(Filter.id('${ada.id}')).run)[0]);`,
      );
      expect(output).toContain(`  skills for this type: ${PEOPLE_SKILL}`);
    }, 60_000);

    test('invokes a skill operation on the host through Operation.invoke', async () => {
      const { runWith } = await setup();
      scored.length = 0;

      const output = await runWith(
        EffectDialect,
        `yield* print('scored', yield* Operation.invoke((yield* Database.resolve('${SCORE_KEY}')), { title: 'Review the PR' }));`,
      );
      expect(output).toEqual('scored 13');
      // The handler ran HERE: the worker only ever held a stand-in definition.
      expect(scored).toEqual(['Review the PR']);
    }, 60_000);

    test('invokes an operation of a skill enabled after the evaluation began, through the host lookup', async () => {
      const { runWith, runWithLookup } = await setup();
      const code = `yield* print('late', yield* Operation.invoke((yield* Database.resolve('${LATE_KEY}')), { title: 'abc' }));`;
      expect(await runWithLookup(EffectDialect, code, lookupLate)).toEqual('late 6');
      // Without a lookup the worker cannot know the operation, and the resolve fails as before.
      expect(await runWith(EffectDialect, code)).toContain('Entity not found');
    }, 60_000);

    test('calls a tool no operation backs through Tools, and never resolves it as an operation', async () => {
      const { runWith } = await setup();

      const output = await runWith(
        EffectDialect,
        `yield* print(yield* Tools.get_weather({ city: 'Paris' }), Object.keys(Tools).join(', '));`,
      );
      expect(output).toEqual('Sunny in Paris get_weather');
    }, 60_000);

    test('passes a stored object to an operation as that same object', async () => {
      const { db, runWith } = await setup();

      // Edited just before the call, so the host's copy is only right once it has caught up.
      const output = await runWith(
        EffectDialect,
        `
        const task = yield* Database.add(Obj.make((yield* Database.resolve('${TASK_DXN}')), { title: 'Write the docs', status: 'open' }));
        Obj.update(task, (task) => { task.status = 'ready'; });
        const result = yield* Operation.invoke((yield* Database.resolve('${FILE_KEY}')), { object: task });
        Obj.update(result.object, (task) => { task.status = 'filed'; });
        yield* print(result.received, result.object.id === task.id, task.status);
      `,
      );
      expect(output).toEqual(`stored ${TASK_TYPENAME} ready true filed`);

      // Polled: nothing names the objects the code edited after its last call, so the host's copy of
      // one it already holds catches up on its own, milliseconds later.
      await expect
        .poll(async () => (await db.query(Filter.type(Task)).run()).map((task) => [task.title, task.status]))
        .toEqual([['Write the docs', 'filed']]);
    }, 60_000);

    test('reads the objects an operation removed and answered with', async () => {
      const { db, runWith } = await setup();

      const output = await runWith(
        EffectDialect,
        `
        const Task = yield* Database.resolve('${TASK_DXN}');
        const first = yield* Database.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
        const second = Obj.make(Task, { title: 'Ship the release', status: 'open' });
        Obj.setParent(second, first);
        yield* Database.add(second);
        const result = yield* Operation.invoke((yield* Database.resolve('${DISCARD_KEY}')), { objects: [first, second] });
        yield* print(result.objects.map((object) => object.id === first.id || object.id === second.id).join(' '));
        yield* print(result.objects.map((object) => Obj.isDeleted(object)).join(' '));
      `,
      );
      expect(output).toEqual('true true\ntrue true');
      expect(await db.query(Filter.type(Task)).run()).toEqual([]);
    }, 60_000);

    test('passes a detached object to an operation as an object of its type', async () => {
      const { db, runWith } = await setup();

      const output = await runWith(
        EffectDialect,
        `
        const draft = Obj.make((yield* Database.resolve('${TASK_DXN}')), { title: 'Review the PR', status: 'open' });
        const result = yield* Operation.invoke((yield* Database.resolve('${FILE_KEY}')), { object: draft });
        yield* print(result.received, result.object.title, Obj.isObject(result.object));
      `,
      );
      expect(output).toEqual(`detached ${TASK_TYPENAME} open Review the PR true`);

      const tasks = await db.query(Filter.type(Task)).run();
      expect(tasks.map((task) => task.title)).toEqual(['Review the PR']);
    }, 60_000);

    test('passes an object that lives in a feed to an operation as that object', async () => {
      const { db, runWith } = await setup();
      const feed = db.add(Feed.make());
      const task = Obj.make(Task, { title: 'Reply to Dana', status: 'open' });
      await db.appendToFeed(feed, [task]);
      await db.flush();

      // A feed item is outside the space's index, so the host finds it by its URI.
      const output = await runWith(
        EffectDialect,
        `
        const task = yield* Database.resolve('${Obj.getURI(task)}');
        const result = yield* Operation.invoke((yield* Database.resolve('${FILE_KEY}')), { object: task });
        yield* print(result.received, result.object.id === task.id);
      `,
      );
      expect(output).toEqual(`stored ${TASK_TYPENAME} open true`);
    }, 60_000);

    test('stores an update, an append and a removal of feed items', async () => {
      const { db, runWith } = await setup();
      const feed = db.add(Feed.make());
      await db.appendToFeed(feed, [
        Obj.make(Task, { title: 'Reply to Dana', status: 'open' }),
        Obj.make(Task, { title: 'Archive the thread', status: 'open' }),
      ]);
      await db.flush();

      const prelude = `
        const Task = yield* Database.resolve('${TASK_DXN}');
        const feed = yield* Database.resolve('${Obj.getURI(feed)}');
        const tasks = yield* Feed.query(feed, Filter.type(Task)).run;
        const titled = (title) => tasks.find((task) => task.title === title);
      `;
      const written = await runWith(
        EffectDialect,
        `${prelude}
        Obj.update(titled('Reply to Dana'), (task) => { task.status = 'done'; });
        yield* Feed.remove(feed, [titled('Archive the thread')]);
        yield* Feed.append(feed, [Obj.make(Task, { title: 'Call Dana', status: 'open' })]);
        yield* Database.flush();
        yield* print('written');
      `,
      );
      expect(written).toEqual('written');

      // A second program has none of the first one's objects: it reads what was stored.
      const stored = await runWith(
        EffectDialect,
        `${prelude}
        yield* print(tasks.map((task) => task.title + ' ' + task.status).sort().join(', '));
      `,
      );
      expect(stored).toEqual('Call Dana open, Reply to Dana done');
    }, 60_000);

    test('names Feed.remove when Database.remove is given a feed item', async () => {
      const { db, runWith } = await setup();
      const feed = db.add(Feed.make());
      await db.appendToFeed(feed, [Obj.make(Task, { title: 'Reply to Dana', status: 'open' })]);
      await db.flush();

      const output = await runWith(
        EffectDialect,
        `
        const feed = yield* Database.resolve('${Obj.getURI(feed)}');
        const [task] = yield* Feed.query(feed, Filter.type(yield* Database.resolve('${TASK_DXN}'))).run;
        yield* Database.remove(task);
      `,
      );
      expect(output).toContain('use `Feed.remove(feed, [item])`');
    }, 60_000);

    test('fails an update of a feed item when the host serves no feed service to store it', async () => {
      const { db, runOn, sandboxWithoutFeeds } = await setup();
      const feed = db.add(Feed.make());
      await db.appendToFeed(feed, [Obj.make(Task, { title: 'Reply to Dana', status: 'open' })]);
      await db.flush();

      const output = await runOn(
        sandboxWithoutFeeds,
        EffectDialect,
        `
        const feed = yield* Database.resolve('${Obj.getURI(feed)}');
        const [task] = yield* Feed.query(feed, Filter.type(yield* Database.resolve('${TASK_DXN}'))).run;
        Obj.update(task, (task) => { task.status = 'done'; });
        yield* print('updated');
      `,
      );
      expect(output).toContain('Feed item cannot be changed');
      expect(output).not.toContain('updated');
    }, 60_000);

    test('passes a reference to an operation as a reference', async () => {
      const { runWith } = await setup();

      const output = await runWith(
        EffectDialect,
        `
        const owner = yield* Database.add(Obj.make((yield* Database.resolve('${PERSON_DXN}')), { name: 'Ada' }));
        const task = yield* Database.add(Obj.make((yield* Database.resolve('${TASK_DXN}')), { title: 'Write the docs', status: 'open' }));
        const result = yield* Operation.invoke((yield* Database.resolve('${FILE_KEY}')), { object: task, owner: Ref.make(owner) });
        yield* print(result.received);
      `,
      );
      expect(output).toEqual(`stored ${TASK_TYPENAME} open owner Ada`);
    }, 60_000);

    test('passes an object where the operation expects a reference to it, as that reference', async () => {
      const { runWith } = await setup();

      const output = await runWith(
        EffectDialect,
        `
        const owner = yield* Database.add(Obj.make((yield* Database.resolve('${PERSON_DXN}')), { name: 'Ada' }));
        const task = yield* Database.add(Obj.make((yield* Database.resolve('${TASK_DXN}')), { title: 'Write the docs', status: 'open' }));
        const result = yield* Operation.invoke((yield* Database.resolve('${FILE_KEY}')), { object: task, owner });
        yield* print(result.received);
      `,
      );
      expect(output).toEqual(`stored ${TASK_TYPENAME} open owner Ada`);
    }, 60_000);

    test('reports a failing effect as a failed tool call', async () => {
      const { runWith } = await setup();
      const output = await runWith(EffectDialect, "yield* Effect.fail(new Error('nope'));");
      expect(output).toContain('Error:');
      expect(output).toContain('nope');
    }, 60_000);

    test('kills a worker whose effect never finishes', async () => {
      const { runWith } = await setup();
      // Synchronous inside the generator, so nothing on the worker's thread can interrupt it.
      expect(await runWith(EffectDialect, 'while (true) {}', '2 seconds')).toContain('the worker was killed');
    }, 60_000);
  });

  test('kills a worker whose code never finishes', async () => {
    const { run } = await setup();
    // A synchronous loop: the case the in-process sandbox cannot even observe, let alone stop,
    // because it blocks the thread the timeout would have to fire on.
    expect(await run('while (true) {}', '2 seconds')).toContain('the worker was killed');
  }, 60_000);

  test('search and read run in the worker over the registry the host lists', async () => {
    const { db, runWith: run } = await setup();
    db.registry.add(Skill.registryEntities(CodeModeSkill.make()));
    const output = await run(
      EffectDialect,
      `
      yield* print(yield* search('relation sourceOf'));
      yield* print(yield* search('zebra'));
      yield* print((yield* read('${CodeModeSkill.key}', 'queries.md')).split('\\n')[0]);
    `,
    );
    expect(output).toContain(`of skill \`${CodeModeSkill.key}\``);
    expect(output.split('\n').slice(-2)).toEqual(['Nothing matches "zebra"; try other words.', '# Queries']);
  });
});

const setup = async () => {
  const builder = new EchoTestBuilder();
  await builder.open();
  onTestFinished(async () => void (await builder.close()));

  const peer = await builder.createPeer({ types: [Task, Person, Tagged, Feed.Feed] });
  const db = await peer.createDatabase();

  const makeSandbox = (entry: URL) =>
    WorkerSandbox.make({
      entry,
      echo: () => ({
        DataService: peer.host.dataService,
        QueryService: peer.host.queryService,
        FeedService: peer.host.feedService,
      }),
    });

  const sandbox = makeSandbox(BUILT_ENTRY);

  /** A host that serves the data and query services only, as one without a feed service does. */
  const sandboxWithoutFeeds = WorkerSandbox.make({
    entry: BUILT_ENTRY,
    echo: () => ({ DataService: peer.host.dataService, QueryService: peer.host.queryService }),
  });

  const services = new ServiceRuntime.ServiceRuntime({
    hostId: 'test',
    providers: [
      generatorProvider('cheap', 0.02),
      generatorProvider('cheaper', 0.01),
      generatorProvider('premium', 0.1),
    ],
  });
  onTestFinished(() => EffectEx.runPromise(services.destroy()));
  const { manager, dispose } = await makeProcessManager(
    ServiceBroker.compose(services.broker, ServiceBroker.fromRegistries([weatherRegistry])),
  );

  onTestFinished(dispose);

  const runtime = Context.make(Database.Service, { db }).pipe(
    Context.add(Operation.Service, hostOperations(db)),

    Context.add(Process.ManagerService, manager),
  );

  /** Runs `code` in a worker exactly as a turn would, returning what it printed. */
  const run = (code: string, timeout?: Duration.Input) => runWith(PlainDialect, code, timeout);

  const runWith = (dialect: Dialect, code: string, timeout?: Duration.Input) => runOn(sandbox, dialect, code, timeout);

  /** Runs against a sandbox pointed at `entry`, for the cases where the entry itself is the subject. */
  const runWithEntry = (entry: URL, code: string) => runOn(makeSandbox(entry), PlainDialect, code);

  /** Runs with the host able to look up an operation no skill bound when the evaluation began. */
  const runWithLookup = (dialect: Dialect, code: string, lookupOperation: FindOperation) =>
    runOn(sandbox, dialect, code, undefined, lookupOperation);

  const runOn = async (
    sandbox: Sandbox.Sandbox,
    dialect: Dialect,
    code: string,
    timeout?: Duration.Input,
    lookupOperation?: FindOperation,
  ) => {
    const result = await callOn(sandbox, dialect, code, timeout, lookupOperation);
    // A failed call's text is what the model is shown in place of a result.
    return untrailed(result.error ?? Schema.decodeUnknownSync(Schema.String)(JSON.parse(String(result.result))));
  };

  /** The tool result itself, for a call whose result is content blocks rather than text. */
  const call = (dialect: Dialect, code: string) => callOn(sandbox, dialect, code);

  const callOn = (
    sandbox: Sandbox.Sandbox,
    dialect: Dialect,
    code: string,
    timeout?: Duration.Input,
    lookupOperation?: FindOperation,
  ) =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const toolkit = makeEvalToolkit({
          dialect,
          sandbox,
          runtime,
          operations: [ScoreOperation, FileOperation, DiscardOperation, WeatherTool, LookupOperation],
          ...(lookupOperation !== undefined ? { lookupOperation } : {}),
          timeout,
        });
        return yield* callTool(yield* toolkit.handlers, {
          _tag: 'toolCall',
          toolCallId: 'test',
          name: EVAL_TOOL_NAME,
          input: JSON.stringify({ title: 'Run the program', code }),
          providerExecuted: false,
        });
      }),
    );

  return { db, sandbox, runtime, run, runWith, runOn, runWithEntry, runWithLookup, call, sandboxWithoutFeeds };
};
