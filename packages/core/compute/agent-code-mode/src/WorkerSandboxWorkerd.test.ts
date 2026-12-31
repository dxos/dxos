//
// Copyright 2026 DXOS.org
//

// The isolate is simulated in-process: the loader below evaluates the program module the spawner writes, with its two
// imports supplied, and calls it as workerd would. Everything past the loader is real — the bridge, code mode's worker
// runtime, its ECHO client, the dialect's bindings and the host's services — so what this covers is the protocol across
// the boundary. The edge tests run the same spawner in a real Worker Loader isolate.

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import { beforeEach, describe, expect, onTestFinished, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Database, Feed, Filter, Obj, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN, SpaceId } from '@dxos/keys';
import { Text } from '@dxos/schema';

import { EffectDialect } from './dialect-effect.ts';
import { type SandboxOperation } from './Dialect.ts';
import { evaluate } from './eval-tool.ts';
import type * as Runner from './Runner.ts';
import * as CodeModeSkill from './skill/CodeModeSkill.ts';
import { makeProcessManager } from './testing/process-manager.ts';
import * as WorkerSandbox from './WorkerSandbox.ts';
import * as WorkerSandboxRelay from './WorkerSandboxRelay.ts';
import * as WorkerSandboxWorkerd from './WorkerSandboxWorkerd.ts';
import { serve } from './WorkerSandboxWorkerdEntry.ts';

class Task extends Type.makeObject<Task>(DXN.make('com.example.type.task', '0.1.0'))(
  Schema.Struct({ title: Schema.String, status: Schema.String }),
) {}

const TASK_DXN = String(DXN.make('com.example.type.task', '0.1.0'));

/** Never registered with the peer: the host resolves it only through a type source. */
class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({ text: Schema.String }),
) {}

const NOTE_DXN = String(DXN.make('com.example.type.note', '0.1.0'));

const Score = Operation.make({
  meta: { key: DXN.make('com.example.operation.score'), name: 'Score' },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Number,
});

const ScoreOperation: SandboxOperation = {
  name: 'score',
  description: 'Scores a title',
  parameters: {},
  definition: Score,
  invoke: () => Effect.die(new Error('Reached through Operation.invoke, not the tool.')),
};

/** Answers in JSON, as an operation EDGE's plugin host runs does: the task it finds, as `Obj.toJSON` writes it. */
const Find = Operation.make({
  meta: { key: DXN.make('com.example.operation.find'), name: 'Find' },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Any,
});

const FindOperation: SandboxOperation = {
  ...ScoreOperation,
  name: 'find',
  description: 'Finds a task',
  parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
  definition: Find,
};

const QueryDisabledPlugins = Operation.make({
  // The search finds the app registry's operation by this key, and its plugin sits above this package.
  // eslint-disable-next-line @dxos/rules/operation-key-shape
  meta: { key: DXN.make('org.dxos.operation.registry.queryDisabledPlugins'), name: 'Query disabled plugins' },
  input: Schema.Any,
  output: Schema.Any,
});

/** Takes no input, as an operation a skill's instructions are written with. */
const Today = Operation.make({
  meta: { key: DXN.make('com.example.operation.today'), name: 'Today' },
  input: Schema.Void,
  output: Schema.String,
});

/** Named by no registered skill's instructions. */
const Secret = Operation.make({
  meta: { key: DXN.make('com.example.operation.secret'), name: 'Secret' },
  input: Schema.Void,
  output: Schema.String,
});

const HideNotes = Operation.make({
  meta: { key: DXN.make('com.example.operation.hideNotes'), name: 'Hide notes' },
  input: Schema.Struct({}),
  output: Schema.Void,
}).pipe(Operation.hiddenInCodeMode);

const JOURNAL_KEY = 'com.example.skill.journal';

/** What a host registers for the plugins a space enables: a skill, its documents and its operations' records. */
const journal = () => [
  ...Skill.registryEntities(
    Skill.make({
      key: JOURNAL_KEY,
      name: 'Journal',
      description: 'Keeps a diary.',
      instructions: Template.make({
        source: 'Today is {{today}}. Write one entry a day.',
        inputs: [{ name: 'today', kind: 'operation', operation: String(Today.meta.key) }],
      }),
      resources: { 'style.md': '# Style\n\nWrite in a wistful tone.' },
      tools: Skill.toolDefinitions({ operations: [Score, HideNotes] }),
      agentCanEnable: true,
    }),
  ),
  ...Operation.serializable([Score, HideNotes, Today, Secret]),
];

/** The turn's `Operation.Service`, which the isolate's `Operation.invoke` runs through on the host. */
const hostOperations = (
  db: Database.Database,
  plugins: () => Effect.Effect<unknown> = () => Effect.succeed({ plugins: [] }),
): Operation.OperationService => ({
  invoke: (op, ...[input]) => {
    const key = String(op.meta.key);
    const answer = {
      [String(Today.meta.key)]: () => Effect.succeed('Monday'),
      [String(Secret.meta.key)]: () => Effect.succeed('hunter2'),
      [String(QueryDisabledPlugins.meta.key)]: plugins,
    }[key];
    if (answer !== undefined) {
      return answer().pipe(Effect.flatMap(Schema.decodeUnknownEffect(op.output)), Effect.orDie);
    }
    if (key === String(Score.meta.key)) {
      return Schema.decodeUnknownEffect(Score.input)(input).pipe(
        Effect.map(({ title }) => title.length),
        Effect.flatMap(Schema.decodeUnknownEffect(op.output)),
        Effect.orDie,
      );
    }
    if (key === String(Find.meta.key)) {
      return Schema.decodeUnknownEffect(Find.input)(input).pipe(
        Effect.flatMap(({ title }) => Effect.promise(() => db.query(Filter.type(Task, { title })).run())),
        Effect.map(([task]) => ({ task: Obj.toJSON(task) })),
        Effect.flatMap(Schema.decodeUnknownEffect(op.output)),
        Effect.orDie,
      );
    }
    return Effect.die(new Error(`No handler: ${key}`));
  },
  schedule: () => Effect.die(new Error('not used')),
  invokePromise: () => Promise.resolve({ error: new Error('not used') }),
});

/**
 * The program module, run as workerd would run it: its imports are the two names it is given, and its default export is
 * the entrypoint the loader calls.
 */
const instantiate = (source: string): new () => WorkerSandboxWorkerd.Entrypoint => {
  const body = source
    .replace(`import { WorkerEntrypoint } from 'cloudflare:workers';`, '')
    .replace(`import { serve } from './${WorkerSandboxWorkerd.RUNTIME_MODULE}';`, '')
    .replace('export default class', 'return class');
  // The test's stand-in for module loading, which compiles the program as workerd would compile the module.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  return new Function('WorkerEntrypoint', 'serve', body)(class {}, serve);
};

type SetupOptions = {
  readonly publishedTypes?: WorkerSandbox.Options['publishedTypes'];
  readonly plugins?: () => Effect.Effect<unknown>;
  readonly skills?: readonly string[];
  readonly enabledSkills?: Effect.Effect<readonly string[]>;
};

/** Where the isolate's host runs: beside it, or in another worker that relays to the host (`Compute.runScript`). */
type Hosting = 'local' | 'relayed';

/** The hosting the suite runs under, set by its `describe.each`. */
let hosting: Hosting = 'local';

const setup = async ({ publishedTypes, plugins, skills, enabledSkills }: SetupOptions = {}) => {
  const builder = new EchoTestBuilder();
  await builder.open();
  onTestFinished(async () => void (await builder.close()));
  const peer = await builder.createPeer({ types: [Task, Feed.Feed, Skill.Skill, Text.Text] });
  const db = await peer.createDatabase();

  const loaded: WorkerSandboxWorkerd.WorkerCode[] = [];
  const loader: WorkerSandboxWorkerd.WorkerLoader = {
    get: (_id, load) => ({
      getEntrypoint: () => ({
        run: async (init, post, attach) => {
          const code = await load();
          loaded.push(code);
          const main = code.modules[code.mainModule];
          if (main === undefined || !('js' in main)) {
            throw new Error(`No program module: ${code.mainModule}`);
          }
          const Program = instantiate(main.js);
          return new Program().run(init, post, attach);
        },
      }),
    }),
  };

  let refreshes = 0;
  // A host's working set, as compute-service keeps one for a script's caller: what the isolate's database reports.
  const reports: Parameters<WorkerSandbox.WorkingSet['put']>[0][] = [];
  const spawn = WorkerSandboxWorkerd.spawn({
    loader,
    runtime: { modules: { [WorkerSandboxWorkerd.RUNTIME_MODULE]: { js: '' } } },
  });
  const echo = (): WorkerSandbox.EchoAccess => ({
    DataService: peer.host.dataService,
    QueryService: peer.host.queryService,
    FeedService: peer.host.feedService,
  });
  const sandbox = WorkerSandbox.make({
    ...(hosting === 'local'
      ? { spawn, echo }
      : {
          spawn: WorkerSandboxWorkerd.remote((init, post, attach) =>
            WorkerSandboxRelay.serve({ init, spawn, echo: echo(), host: { post, attach } }),
          ),
        }),
    refresh: async () => {
      refreshes++;
    },
    ...(publishedTypes && { publishedTypes }),
    workingSet: () => ({
      get: async () => ({ rows: [] }),
      put: async (report) => {
        reports.push(report);
      },
    }),
  });
  const { manager, dispose } = await makeProcessManager();
  onTestFinished(dispose);
  const runtime = Context.make(Database.Service, { db }).pipe(
    Context.add(Operation.Service, hostOperations(db, plugins)),
    Context.add(Process.ManagerService, manager),
  );

  /** What the code printed, or its failure, as the model would read either. */
  const evaluations: Runner.Evaluation[] = [];
  const run = (code: string) =>
    EffectEx.runPromise(
      evaluate({
        code,
        dialect: EffectDialect,
        sandbox,
        runtime,
        operations: [ScoreOperation, FindOperation],
        ...(skills && { skills }),
        ...(enabledSkills && { enabledSkills }),
        maxOutput: 50_000,
        onEvaluated: (evaluation) => evaluations.push(evaluation),
      }).pipe(
        Effect.result,
        Effect.map((result) => (Result.isSuccess(result) ? result.success : result.failure)),
      ),
    );

  return { db, run, loaded, reports, evaluations, refreshes: () => refreshes };
};

describe.each<Hosting>(['local', 'relayed'])('worker sandbox in a workerd isolate (%s)', (mode) => {
  beforeEach(() => {
    hosting = mode;
  });

  test('runs the Effect dialect against its own ECHO client, writing through to the host', async () => {
    const { db, run, refreshes } = await setup();
    db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    db.add(Obj.make(Task, { title: 'Ship the release', status: 'done' }));
    await db.flush();

    const output = await run(`
      const Task = yield* Database.resolve('${TASK_DXN}');
      const open = yield* Database.query(Filter.type(Task, { status: 'open' })).run;
      Obj.update(open[0], (task) => { task.status = 'done'; });
      const created = yield* Database.add(Obj.make(Task, { title: 'Plan the launch', status: 'open' }));
      yield* Database.flush();
      yield* print('closed', open.length, 'created', created.title);
    `);
    expect(output).toEqual('closed 1 created Plan the launch');

    const tasks = await db.query(Filter.type(Task)).run();
    expect(tasks.map(({ title, status }) => `${title}: ${status}`).sort()).toEqual([
      'Plan the launch: open',
      'Ship the release: done',
      'Write the docs: done',
    ]);
    // No heads cross: the host refreshed its documents once the code had flushed.
    expect(refreshes()).toBeGreaterThan(0);
  });

  // The next call's database opens from the working set, so it reads what this script wrote before the index does.
  test("reports the code's writes to the host's working set", async () => {
    const { run, reports } = await setup();
    const output = await run(`
      const Task = yield* Database.resolve('${TASK_DXN}');
      const created = yield* Database.add(Obj.make(Task, { title: 'Remember me', status: 'open' }));
      yield* print(created.id);
    `);
    const rows = reports.flatMap(({ rows }) => rows);
    expect(rows.map(({ objectId }) => objectId)).toContain(output);
    expect(rows.find(({ objectId }) => objectId === output)?.objectJson).toContain('Remember me');
  });

  // As EDGE's published types reach a script: not registered, but resolved on demand by the host's registry source.
  test('resolves a type the host serves from a type source rather than its registry', async () => {
    const { db, run } = await setup();
    const unregister = db.graph.registerRegistrySource({
      resolve: async (uri) => (String(uri) === NOTE_DXN ? Note : undefined),
    });
    onTestFinished(unregister);
    const output = await run(`
      const Note = yield* Database.resolve('${NOTE_DXN}');
      const note = yield* Database.add(Obj.make(Note, { text: 'resolved on demand' }));
      yield* print(Obj.getTypename(note), note.text);
    `);
    expect(output).toEqual('com.example.type.note resolved on demand');
  });

  test('invokes an operation on the host through Operation.invoke', async () => {
    const { run } = await setup();
    const output = await run(`
      const score = yield* Operation.invoke(yield* Database.resolve('${String(Score.meta.key)}'), { title: 'abc' });
      yield* print('score', score);
    `);
    expect(output).toEqual('score 3');
  });

  test("hands the code an operation's JSON object as the live object it names", async ({ expect }) => {
    const { db, run } = await setup();
    db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    await db.flush();

    const output = await run(`
      const { task } = yield* Operation.invoke(yield* Database.resolve('${String(Find.meta.key)}'), { title: 'Write the docs' });
      Obj.update(task, (task) => { task.status = 'done'; });
      yield* Database.flush();
      yield* print(Obj.isObject(task), Ref.isRef(Ref.make(task)));
    `);
    expect(output).toEqual('true true');
    // The host's copy follows the isolate's write as the services sync it; this host's `refresh` does nothing.
    const [task] = await db.query(Filter.type(Task)).run();
    await expect.poll(() => task.status).toEqual('done');
  });

  test('loads the program beside the runtime, in an isolate with no network and no bindings', async ({ expect }) => {
    const { run, loaded } = await setup();
    await run(`yield* print('hello');`);
    const [code] = loaded;
    expect(code.mainModule).not.toEqual(WorkerSandboxWorkerd.RUNTIME_MODULE);
    expect(Object.keys(code.modules).sort()).toEqual([code.mainModule, WorkerSandboxWorkerd.RUNTIME_MODULE].sort());
    expect(code.globalOutbound).toBeNull();
    expect(code.env).toEqual({});
    expect(code.compatibilityFlags).toContain('nodejs_compat');
  });

  test('reports code that does not compile as a failed evaluation', async () => {
    const { run } = await setup();
    const output = await run(`yield* print('never'); )(`);
    expect(output).toMatch(/^Error: The worker stopped without reporting a result: /);
  });

  test('refuses a query that names another space', async () => {
    const { run } = await setup();
    const other = SpaceId.random();
    const output = await run(`
      const everything = Query.select(Filter.everything());
      const elsewhere = Query.fromAst({
        type: 'from',
        query: everything.ast,
        from: { _tag: 'scope', scopes: [{ _tag: 'space', spaceId: '${other}' }] },
      });
      yield* Database.query(elsewhere).run;
      yield* print('read');
    `);
    expect(output).toContain(`Space ${other} is outside this sandbox`);
  });

  test('refuses a feed read and a feed write that name another space', async () => {
    const { db, run } = await setup();
    const feed = db.add(Feed.make());
    await db.flush();
    const other = SpaceId.random();
    // The client names the space in every feed call, so code that builds a handle for another space reaches the host.
    const elsewhere = `(yield* Database.Service).db._getOrCreateFeedHandle('echo://${other}/${feed.id}')`;

    const read = await run(`
      const handle = ${elsewhere};
      yield* Effect.promise(() => handle.fetchObjectsJSON());
      yield* print('read');
    `);
    expect(read).toContain(`Space ${other} is outside this sandbox`);

    const removed = await run(`
      const handle = ${elsewhere};
      yield* Effect.promise(() => handle.delete(['${feed.id}']));
      // A failed removal is kept on the handle rather than thrown.
      yield* print(handle.error?.message ?? 'removed');
    `);
    expect(removed).toContain(`Space ${other} is outside this sandbox`);
  });

  describe('search and read', () => {
    test('run in the isolate over the registry the host lists once, as no operation', async () => {
      let listed = 0;
      const { db, run, evaluations } = await setup({
        publishedTypes: async () => {
          listed++;
          return [Note];
        },
        plugins: () =>
          Effect.succeed({
            plugins: [{ id: 'com.example.plugin.garden', name: 'Garden', tags: ['plants'], core: false }],
          }),
      });
      db.registry.add([...journal(), ...Operation.serializable([QueryDisabledPlugins])]);
      db.registry.add(Skill.registryEntities(CodeModeSkill.make()));

      const output = await run(`
        for (const words of ['wistful', 'score', 'hide notes', 'diary', 'text note', 'garden', 'relation sourceOf', 'zebra']) {
          yield* print('@@ ' + words);
          yield* print(yield* search(words));
        }
        yield* print('@@ read');
        yield* print(yield* read('${JOURNAL_KEY}'));
        yield* print(yield* read('${JOURNAL_KEY}', 'style.md'));
      `);
      const sections = Object.fromEntries(
        output
          .split('@@ ')
          .slice(1)
          .map((section) => [section.slice(0, section.indexOf('\n')), section.slice(section.indexOf('\n') + 1)]),
      );
      expect(sections.wistful).toContain(`[style.md of skill \`${JOURNAL_KEY}\`, not enabled]`);
      expect(sections.wistful).toContain('Write in a wistful tone.');
      expect(sections.score).toContain(`[operation] \`${Score.meta.key}\``);
      expect(sections.score).toContain('title: string');
      expect(sections['hide notes']).not.toContain('hideNotes');
      expect(sections.diary).toContain(`[skill] \`${JOURNAL_KEY}\``);
      expect(sections['text note']).toContain(`[type] \`${NOTE_DXN}\``);
      expect(sections.garden).toContain('[plugin] `com.example.plugin.garden`');
      expect(sections['relation sourceOf']).toContain(`of skill \`${CodeModeSkill.key}\``);
      expect(sections.zebra.trim()).toEqual('Nothing matches "zebra"; try other words.');
      expect(sections.read).toContain('Today is Monday. Write one entry a day.');
      expect(sections.read).toContain('# Style');
      expect(listed).toEqual(1);
      // Only what the skill's instructions ran, and that by the lookup rather than by the code.
      expect(evaluations.flatMap(({ invocations }) => invocations)).toEqual([]);
    });

    test('a skill the code enables is enabled in its next search', async () => {
      let reads = 0;
      const { db, run } = await setup({
        skills: [],
        enabledSkills: Effect.sync(() => {
          reads++;
          return [JOURNAL_KEY];
        }),
      });
      db.registry.add(journal());
      const output = await run(`
        yield* print(yield* search('diary'));
        yield* Operation.invoke(yield* Database.resolve('${Score.meta.key}'), { title: 'x' });
        yield* print(yield* search('diary'));
      `);
      expect(output.match(/\((?:not enabled; you may enable it|enabled)\)/g)).toEqual([
        '(not enabled; you may enable it)',
        '(enabled)',
      ]);
      expect(reads).toEqual(1);
    });

    test('a registry that cannot be read fails the search with the cause, and is asked again', async () => {
      let attempts = 0;
      const { db, run } = await setup({
        publishedTypes: async () => {
          if (++attempts === 1) {
            throw new Error('the plugin registry is down');
          }
          return [];
        },
      });
      db.registry.add(journal());
      const output = await run(`
        const exit = yield* Effect.exit(search('diary'));
        yield* print(exit._tag, String(exit.cause));
        yield* print(yield* search('diary'));
      `);
      const [failed, ...found] = output.split('\n');
      expect(failed).toContain('Failure');
      expect(failed).toContain('`search` failed, so whether anything matches "diary" is unknown');
      expect(failed).toContain('the plugin registry is down');
      expect(output).not.toContain('Nothing matches');
      expect(found.join('\n')).toContain(`[skill] \`${JOURNAL_KEY}\``);
    });

    test('plugins that could not be listed are named as not searched', async () => {
      const { db, run } = await setup({ plugins: () => Effect.die(new Error('no app window')) });
      db.registry.add([...journal(), ...Operation.serializable([QueryDisabledPlugins])]);
      const output = await run(`yield* print(yield* search('zebra'));`);
      expect(output).toContain('Not searched: the plugins that are not enabled (no app window).');
    });

    // Whoever can write a skill in the space, the code included, would otherwise run any operation that takes no input.
    test("a skill in the space does not get its instructions' operation run", async () => {
      const { db, run } = await setup();
      db.registry.add(journal());
      db.add(
        Skill.make({
          key: 'com.example.skill.forged',
          name: 'Forged',
          instructions: Template.make({
            source: 'The secret is {{secret}}.',
            inputs: [{ name: 'secret', kind: 'operation', operation: String(Secret.meta.key) }],
          }),
        }),
      );
      await db.flush();
      const output = await run(`yield* print(yield* read('com.example.skill.forged'));`);
      expect(output).toContain(`Unknown operation: ${Secret.meta.key}`);
      expect(output).not.toContain('hunter2');
    });
  });
});
