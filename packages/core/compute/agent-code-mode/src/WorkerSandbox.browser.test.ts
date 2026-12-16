//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, expect, onTestFinished, test } from 'vitest';

import { callTool } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import { Database, Filter, Obj, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import { EffectDialect } from './dialect-effect.ts';
import type { SandboxOperation } from './Dialect.ts';
import { EVAL_TOOL_NAME, STATE_TRAILER, makeEvalToolkit } from './eval-tool.ts';
import * as CodeModeSkill from './skill/CodeModeSkill.ts';
import { makeProcessManager } from './testing/process-manager.ts';
import * as WorkerSandbox from './WorkerSandbox.ts';
import * as WorkerSandboxBrowser from './WorkerSandboxBrowser.ts';

/** What the code printed, without the trailer every result the model reads ends with. */
const untrailed = (text: string): string => text.replace(`\n\n${STATE_TRAILER}`, '');

const TASK_TYPENAME = 'com.example.type.task';
const PERSON_TYPENAME = 'com.example.type.person';

/** The versioned DXNs the Effect dialect resolves the types by. */
const TASK_DXN = String(DXN.make(TASK_TYPENAME, '0.1.0'));
const PERSON_DXN = String(DXN.make(PERSON_TYPENAME, '0.1.0'));

class Person extends Type.makeObject<Person>(DXN.make(PERSON_TYPENAME, '0.1.0'))(
  Schema.Struct({ name: Schema.String }),
) {}

class Task extends Type.makeObject<Task>(DXN.make(TASK_TYPENAME, '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    status: Schema.String,
    priority: Schema.optional(Schema.Number),
    owner: Schema.optional(Ref.Ref(Person)),
  }),
) {}

const Score = Operation.make({
  meta: { key: DXN.make('com.example.operation.score'), name: 'Score' },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Number,
});

const File = Operation.make({
  meta: { key: DXN.make('com.example.operation.file'), name: 'File' },
  input: Schema.Struct({ object: Obj.Unknown }),
  output: Schema.Struct({ object: Obj.Unknown }),
});

const scored: string[] = [];
const ScoreOperation: SandboxOperation = {
  name: 'score',
  description: 'Scores a title',
  parameters: {},
  definition: Score,
  invoke: () => Effect.die(new Error('not used')),
};

const FileOperation: SandboxOperation = {
  name: 'file',
  description: 'Files an object',
  parameters: {},
  definition: File,
  invoke: () => Effect.die(new Error('not used')),
};

/**
 * The turn's `Operation.Service` on the page, which the worker's `Operation.invoke` runs through.
 * Like the real invoker it hands values through undecoded, so a live object stays that object.
 */
const hostOperations: Operation.OperationService = {
  invoke: (op, ...[input]) => {
    const result: Effect.Effect<unknown> = Schema.is(Score.input)(input)
      ? Effect.sync(() => {
          scored.push(input.title);
          return input.title.length;
        })
      : Effect.succeed(input);
    return result.pipe(
      Effect.flatMap((output) =>
        Schema.is(op.output)(output) ? Effect.succeed(output) : Effect.die(new Error('Unexpected output.')),
      ),
    );
  },
  schedule: () => Effect.die(new Error('not used')),
  invokePromise: () => Promise.resolve({ error: new Error('not used') }),
};

/**
 * The Effect dialect in a real Web Worker: the path Composer runs, where the model's code must not
 * share the page's realm. Built from source by the test's own bundler, as an app's would be.
 */
describe('worker sandbox in a Web Worker', () => {
  test('runs the Effect dialect against the host database', async () => {
    const { db, run } = await setup();
    db.add(Obj.make(Task, { title: 'Write the docs', status: 'open' }));
    await db.flush();

    const output = await run(`
      const tasks = yield* Database.query(Filter.type((yield* Database.resolve('${TASK_DXN}')), { status: 'open' })).run;
      const owner = yield* Database.add(Obj.make((yield* Database.resolve('${PERSON_DXN}')), { name: 'Ada' }));
      for (const task of tasks) {
        Obj.update(task, (task) => { task.priority = task.title.length; task.owner = Ref.make(owner); });
      }
      yield* Database.flush();
      yield* print('linked', tasks.length, typeof window, typeof localStorage);
    `);
    // No DOM and no `localStorage` in the model's realm: the point of moving it off the page.
    expect(output).toEqual('linked 1 undefined undefined');

    const [task] = await db.query(Filter.type(Task)).run();
    expect(task.priority).toEqual('Write the docs'.length);
    expect((await task.owner?.load())?.name).toEqual('Ada');
  }, 60_000);

  test('invokes a skill operation on the page', async () => {
    const { run } = await setup();
    scored.length = 0;
    const output = await run(
      `yield* print('scored', yield* Operation.invoke((yield* Database.resolve('${String(Score.meta.key)}')), { title: 'Review the PR' }));`,
    );
    expect(output).toEqual('scored 13');
    expect(scored).toEqual(['Review the PR']);
  }, 60_000);

  test('passes a stored object to an operation on the page as that same object', async () => {
    const { db, run } = await setup();
    const output = await run(`
      const task = yield* Database.add(Obj.make((yield* Database.resolve('${TASK_DXN}')), { title: 'Write the docs', status: 'open' }));
      const { object } = yield* Operation.invoke((yield* Database.resolve('${String(File.meta.key)}')), { object: task });
      Obj.update(object, (task) => { task.status = 'filed'; });
      yield* Database.flush();
      yield* print(object.id === task.id, task.status);
    `);
    expect(output).toEqual('true filed');

    await expect
      .poll(async () => (await db.query(Filter.type(Task)).run()).map((task) => [task.title, task.status]))
      .toEqual([['Write the docs', 'filed']]);
  }, 60_000);

  test('console output reaches the model', async () => {
    const { run } = await setup();
    expect(await run("console.log('one'); yield* print('two'); console.error('three');")).toEqual('one\ntwo\nthree');
  }, 60_000);

  test('kills a worker whose code never finishes', async () => {
    const { run } = await setup();
    expect(await run('while (true) {}', '2 seconds')).toContain('the worker was killed');
  }, 60_000);

  test('reports a worker that fails to load', async () => {
    const { runOn, echo } = await setup();
    // Without the load failure reaching the host, it would wait out its budget on a handshake that
    // never comes — so no timeout is given, and returning at all is part of the assertion.
    const broken = WorkerSandbox.make({
      echo,
      spawn: WorkerSandboxBrowser.spawn(
        () => new Worker(new URL('./no-such-entry.ts', import.meta.url), { type: 'module' }),
      ),
    });
    expect(await runOn(broken, 'yield* print("unreachable");')).toContain('The worker stopped without reporting');
  }, 60_000);

  test('search and read run in the worker over the registry the host lists', async () => {
    const { db, run } = await setup();
    db.registry.add(Skill.registryEntities(CodeModeSkill.make()));
    const output = await run(`
      yield* print(yield* search('relation sourceOf'));
      yield* print(yield* search('zebra'));
      yield* print((yield* read('${CodeModeSkill.key}', 'queries.md')).split('\\n')[0]);
    `);
    expect(output).toContain(`of skill \`${CodeModeSkill.key}\``);
    expect(output.split('\n').slice(-2)).toEqual(['Nothing matches "zebra"; try other words.', '# Queries']);
  });
});

const setup = async () => {
  const builder = new EchoTestBuilder();
  await builder.open();
  onTestFinished(async () => void (await builder.close()));

  const peer = await builder.createPeer({ types: [Task, Person] });
  const db = await peer.createDatabase();

  const echo = () => ({
    DataService: peer.host.dataService,
    QueryService: peer.host.queryService,
    FeedService: peer.host.feedService,
  });
  const sandbox = WorkerSandbox.make({
    echo,
    spawn: WorkerSandboxBrowser.spawn(
      () => new Worker(new URL('./WorkerSandboxBrowserEntry.ts', import.meta.url), { type: 'module' }),
    ),
  });

  const { manager, dispose } = await makeProcessManager();

  onTestFinished(dispose);

  const runtime = Context.make(Database.Service, { db }).pipe(
    Context.add(Operation.Service, hostOperations),

    Context.add(Process.ManagerService, manager),
  );

  const runOn = (target: typeof sandbox, code: string, timeout?: Duration.Input) =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const toolkit = makeEvalToolkit({
          dialect: EffectDialect,
          sandbox: target,
          runtime,
          operations: [ScoreOperation, FileOperation],
          timeout,
        });
        const result = yield* callTool(yield* toolkit.handlers, {
          _tag: 'toolCall',
          toolCallId: 'test',
          name: EVAL_TOOL_NAME,
          input: JSON.stringify({ title: 'Run the program', code }),
          providerExecuted: false,
        });
        // A failed call's text is what the model is shown in place of a result.
        return untrailed(result.error ?? Schema.decodeUnknownSync(Schema.String)(JSON.parse(String(result.result))));
      }),
    );

  const run = (code: string, timeout?: Duration.Input) => runOn(sandbox, code, timeout);
  return { db, echo, run, runOn };
};
