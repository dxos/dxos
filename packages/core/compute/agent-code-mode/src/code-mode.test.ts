//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import { expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { callTool } from '@dxos/ai';
import { LanguageModelFixture } from '@dxos/ai/testing';
import { TrajectoryStore } from '@dxos/assistant';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Type } from '@dxos/echo';
import { HypergraphImpl } from '@dxos/echo-client';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId } from '@dxos/keys';
import { type ContentBlock, Message } from '@dxos/types';

import { EffectDialect } from './dialect-effect.ts';
import { PlainDialect } from './dialect-plain.ts';
import type { Dialect, SandboxOperation } from './Dialect.ts';
import { EVAL_TOOL_NAME, STATE_TRAILER, evaluate, makeEvalToolkit } from './eval-tool.ts';
import { DEFAULT_MAX_OUTPUT } from './printer.ts';
import { makeCodeModeTurnProducer } from './producer.ts';
import type * as Runner from './Runner.ts';
import * as Sandbox from './Sandbox.ts';
import * as CodeModeSkill from './skill/CodeModeSkill.ts';

/** What the code printed, without the trailer every result the model reads ends with. */
const untrailed = (text: string): string => text.replace(`\n\n${STATE_TRAILER}`, '');

EntityId.dangerouslyDisableRandomness();

const TASK_TYPENAME = 'com.example.type.task';

/** A type no layer registers, which only a type source supplies. */
const NOTE_TYPENAME = 'com.example.type.note';

/** The versioned DXN the effect dialect resolves the type by. */
const TASK_DXN = String(DXN.make(TASK_TYPENAME, '0.1.0'));

class Task extends Type.makeObject<Task>(DXN.make(TASK_TYPENAME, '0.1.0'))(
  Schema.Struct({
    title: Schema.String.annotate({ description: 'Short title of the task.' }),
    status: Schema.String.annotate({ description: 'One of "open" or "done".' }),
    priority: Schema.optional(Schema.Number).annotate({ description: 'Priority score, higher is more urgent.' }),
  }),
) {}

/** Records every score the agent asked for, so a test can assert the operation ran from inside code. */
const scored: string[] = [];

const Score = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.score'),
    name: 'Score',
    // Says exactly what the handler does. An earlier version promised "a number between 0 and 10"
    // while returning the title's length, and both dialects spent their whole turn budget proving
    // the contradiction rather than writing data they had reason to distrust — correct of them, and
    // a bad fixture.
    description: "Scores a task title for urgency. Returns the title's length as the score.",
  },
  input: Schema.Struct({
    title: Schema.String.annotate({ description: 'The title to score' }),
  }),
  output: Schema.Number,
});

const handlers = OperationHandlerSet.make(
  Score.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ title }) {
        scored.push(title);
        // Deterministic, so the assertion is on what the agent did with the score, not on the score.
        return title.length;
      }),
    ),
  ),
);

const ScoreSkill = Skill.make({
  key: 'com.example.skill.score',
  name: 'Scoring',
  tools: Skill.toolDefinitions({ operations: [Score] }),
});

const testLayerOptions = {
  types: [Task, Feed.Feed, Skill.Skill],
  // Code mode states the Skill Manager, so its operations need their handlers.
  operationHandlers: [handlers, SkillManagerSkill.Handlers],
  skills: [ScoreSkill],
};

const TestLayer = AssistantTestLayer({
  ...testLayerOptions,
  agent: { makeTurnProducer: makeCodeModeTurnProducer() },
});

/**
 * The agent scenarios run on every dialect: the turn loop is shared, so what differs between the
 * columns is only what the model made of the API it was given — which is the thing worth watching.
 */
const DIALECTS: { name: string; dialect: Dialect }[] = [
  { name: 'plain', dialect: PlainDialect },
  { name: 'effect', dialect: EffectDialect },
];

const agentTestLayer = (dialect: Dialect) =>
  AssistantTestLayer({
    ...testLayerOptions,
    agent: { makeTurnProducer: makeCodeModeTurnProducer({ dialect }) },
  });

const seedTasks = Effect.fnUntraced(function* () {
  const tasks = [
    Obj.make(Task, { title: 'Write the docs', status: 'open' }),
    Obj.make(Task, { title: 'Fix the build', status: 'open' }),
    Obj.make(Task, { title: 'Ship the release', status: 'done' }),
  ];
  yield* Effect.forEach(tasks, (task) => Database.add(task));
  yield* Database.flush();
  return tasks;
});

const feedText = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const messages = yield* TrajectoryStore.messages(feed);
  return messages.map(Message.extractText).join('\n');
});

/** A typed failure for the effect dialect's error path — an Effect channel never carries a bare `Error`. */
class ProbeError extends Schema.TaggedError<ProbeError>('ProbeError')('ProbeError', {
  detail: Schema.String,
}) {}

/** The one operation the sandbox tests expose, standing in for a skill-bound tool. */
const ScoreOperation: SandboxOperation = {
  name: 'score',
  description: 'Scores a title',
  parameters: {},
  // The real definition, so a dialect that hands the model the operation itself has one to resolve.
  definition: Score,
  invoke: (input: unknown) => Effect.succeed((input as { title: string }).title.length),
};

/** The DXN the effect dialect resolves the operation by, not its derived tool name. */
const SCORE_KEY = String(Score.meta.key);

/** Runs `code` through the eval tool exactly as a turn would: what the model is shown, and whether the call failed. */
const runEvalResult = Effect.fnUntraced(function* (code: string, dialect: Dialect = PlainDialect) {
  const runtime = yield* Effect.context<Database.Service | Operation.Service | Process.ManagerService>();
  const toolkit = makeEvalToolkit({
    dialect: { ...dialect, bindings: (context) => ({ ...dialect.bindings(context), ProbeError }) },
    sandbox: Sandbox.inProcess,
    runtime,
    operations: [ScoreOperation],
  });
  const result = yield* callTool(yield* toolkit.handlers, {
    _tag: 'toolCall',
    toolCallId: 'test',
    name: EVAL_TOOL_NAME,
    input: JSON.stringify({ title: 'Run the program', code }),
    providerExecuted: false,
  });
  if (result.error !== undefined) {
    expect(result.result).toBeUndefined();
    return { output: untrailed(result.error), ok: false };
  }
  return { output: untrailed(Schema.decodeUnknownSync(Schema.String)(JSON.parse(String(result.result)))), ok: true };
});

/** Runs `code` through the eval tool exactly as a turn would, returning what it printed. */
/** Registers code mode's skill, with its resources, as the producer does at the start of a turn. */
const registerCodeModeSkill = Effect.gen(function* () {
  const { db } = yield* Database.Service;
  db.registry.add(Skill.registryEntities(CodeModeSkill.make()));
});

const runEval = (code: string, dialect: Dialect = PlainDialect) =>
  runEvalResult(code, dialect).pipe(Effect.map(({ output }) => output));

describe('code mode', { tags: ['model-fixture'] }, () => {
  //
  // The sandbox itself, with no model in the loop.
  //

  it.effect(
    'the sandbox reads, writes and invokes operations',
    Effect.fnUntraced(
      function* (_) {
        yield* seedTasks();

        const output = yield* runEval(`
          const tasks = await query('${TASK_TYPENAME}', { status: 'open' });
          for (const task of tasks) {
            update(task, (task) => { task.priority = task.title.length; });
          }
          await flush();
          print('updated:', tasks.length);
        `);
        expect(output).toEqual('updated: 2');

        const created = yield* runEval(`
          const task = await make('${TASK_TYPENAME}', { title: 'Review the PR', status: 'open' });
          await add(task);
          await flush();
          const open = await query('${TASK_TYPENAME}', { status: 'open' });
          print('open:', open.length);
          print('scored:', await ops.score({ title: task.title }));
        `);
        expect(created).toEqual('open: 3\nscored: 13');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'evaluate answers with the text the eval tool returns',
    Effect.fnUntraced(
      function* (_) {
        const runtime = yield* Effect.context<Database.Service | Operation.Service | Process.ManagerService>();
        const run = (code: string) =>
          evaluate({ code, dialect: PlainDialect, sandbox: Sandbox.inProcess, runtime, operations: [ScoreOperation] });

        const code = "print('scored', await ops.score({ title: 'abc' }));";
        expect(yield* run(code)).toEqual((yield* runEvalResult(code)).output);

        const failing = "print('before'); throw new Error('boom');";
        const failure = yield* run(failing).pipe(Effect.flip);
        expect(failure).toEqual((yield* runEvalResult(failing)).output);
        expect(failure).toEqual('before\nError: boom');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the sandbox returns printed output as plain text',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult("print('one'); print('two', { three: 3 });");
        expect(ok).toBe(true);
        expect(output).toEqual('one\ntwo {\n  "three": 3\n}');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the sandbox reports a throw as a failed tool call rather than failing the turn',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult("throw new Error('boom');");
        expect(ok).toBe(false);
        expect(output).toEqual('Error: boom');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a failed tool call carries everything printed before the throw',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult("print('first'); print('second'); throw new Error('boom');");
        expect(ok).toBe(false);
        expect(output).toEqual('first\nsecond\nError: boom');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a thrown string fails the tool call with that string',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult("print('before'); throw 'oops';");
        expect(ok).toBe(false);
        expect(output).toEqual('before\nError: oops');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the sandbox caps its output and tells the model it did',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult(`print('x'.repeat(${DEFAULT_MAX_OUTPUT + 1_000}));`);
        expect(ok).toBe(true);
        expect(output).toContain(`capped at ${DEFAULT_MAX_OUTPUT} characters`);
        expect(output.length).toBeLessThan(DEFAULT_MAX_OUTPUT + 500);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a failure is reported even after the output budget is spent',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult(
          `print('x'.repeat(${DEFAULT_MAX_OUTPUT + 1_000})); throw new Error('boom');`,
        );
        expect(ok).toBe(false);
        expect(output.endsWith('Error: boom')).toBe(true);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'yielding something that is not an effect points at Database.load',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult('yield* Promise.resolve(1);', EffectDialect);
        expect(ok).toBe(false);
        expect(output).toContain('is not iterable');
        expect(output).toContain('yield* Database.load(ref)');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a name left over from an earlier call says each call is a fresh program',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult('yield* print(mailbox.id);', EffectDialect);
        expect(ok).toBe(false);
        expect(output).toContain('mailbox is not defined');
        expect(output).toContain('each eval call is a fresh program');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  // Operation inputs and printed objects name a type without its version, so the model resolves it that way.
  it.effect(
    'a type DXN without its version resolves to the version registered',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* runEval(
          `const Task = yield* Database.resolve('dxn:${TASK_TYPENAME}'); yield* print(Type.getVersion(Task));`,
          EffectDialect,
        );
        expect(output).toEqual('0.1.0');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  // As models write them, after the typenames printed objects and operation inputs show.
  it.effect(
    'a typename, a versionless DXN and a bare object id each name what they mean',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* runEval(
          [
            `const Task = yield* Database.resolve('${TASK_DXN}');`,
            "const task = yield* Database.add(Obj.make(Task, { title: 'Named', status: 'open' }));",
            `const byTypename = yield* Database.query(Filter.type('${TASK_TYPENAME}', { title: 'Named' })).run;`,
            `const byDxn = yield* Database.query(Filter.type('dxn:${TASK_TYPENAME}', { title: 'Named' })).run;`,
            'const byId = yield* Database.resolve(task.id);',
            'yield* print(byTypename.length, byDxn.length, byId.title);',
          ].join('\n'),
          EffectDialect,
        );
        expect(output).toEqual('1 1 Named');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  // Found on EDGE: a program that created a document and then failed was run again whole, creating a second one.
  it.effect(
    'a failure after an operation ran says what it did was kept',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult(
          `yield* Operation.invoke(yield* Database.resolve('${SCORE_KEY}'), { title: 'a' }); throw new Error('boom');`,
          EffectDialect,
        );
        expect(ok).toBe(false);
        expect(output).toContain(`these operations ran before the failure, and what they did was kept: ${SCORE_KEY}`);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'yield* inside a callback points at a for loop',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult('[1, 2].map((n) => yield* print(n));', EffectDialect);
        expect(ok).toBe(false);
        expect(output).toContain('loop with `for … of` instead');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a combinator handler that returns a plain value points at Effect.succeed',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult(
          "yield* Effect.fail('x').pipe(Effect.catch(() => null));",
          EffectDialect,
        );
        expect(ok).toBe(false);
        expect(output).toContain('`Effect.succeed(value)`, not the value');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'an Effect 3 name points at its Effect 4 one',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult(
          'yield* Effect.void.pipe(Effect.catchAll(() => Effect.void));',
          EffectDialect,
        );
        expect(ok).toBe(false);
        expect(output).toContain('`Effect.catch` replaces `Effect.catchAll`');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a DXN that does not resolve points at the catalogs; an object URI behind dxn: resolves',
    Effect.fnUntraced(
      function* (_) {
        const type = yield* runEvalResult("yield* Database.resolve('dxn:com.example.type.nothing');", EffectDialect);
        expect(type.output).toContain("a type's with its version");
        const object = yield* runEval(
          [
            `const Task = yield* Database.resolve('${TASK_DXN}');`,
            "const task = yield* Database.add(Obj.make(Task, { title: 'Found again', status: 'open' }));",
            "const again = yield* Database.resolve('dxn:' + Obj.getURI(task));",
            'yield* print(again.title);',
          ].join('\n'),
          EffectDialect,
        );
        expect(object).toEqual('Found again');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'print without yield* still prints, once the program ends',
    Effect.fnUntraced(
      function* (_) {
        expect(yield* runEval("print('hello');", EffectDialect)).toEqual('hello');
        expect(yield* runEval("print('later'); yield* print('first');", EffectDialect)).toEqual('first\nlater');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "read gives the code mode skill's instructions, which name its resources, and each resource",
    Effect.fnUntraced(
      function* (_) {
        yield* registerCodeModeSkill;
        const output = yield* runEval(
          `
          const instructions = yield* read('${CodeModeSkill.key}');
          yield* print(instructions.includes('yield* search(words)'), instructions.split('\\n').at(-1));
          yield* print((yield* read('${CodeModeSkill.key}', 'queries.md')).split('\\n')[0]);
        `,
          EffectDialect,
        );
        expect(output).toEqual(
          'true Resources (read one with its name): `database.md`, `queries.md`, `operations.md`, `printing.md`, `errors.md`, `api.md`\n' +
            '# Queries',
        );
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the effect dialect reads, writes and invokes operations through the ECHO API',
    Effect.fnUntraced(
      function* (_) {
        yield* seedTasks();

        const output = yield* runEval(
          `
          const tasks = yield* Database.query(Filter.type((yield* Database.resolve('${TASK_DXN}')), { status: 'open' })).run;
          yield* print('open', tasks.length);
          for (const task of tasks) {
            Obj.update(task, (task) => { task.priority = task.title.length; });
          }
          const created = yield* Database.add(Obj.make((yield* Database.resolve('${TASK_DXN}')), { title: 'Review the PR', status: 'open' }));
          yield* Database.flush();
          yield* print('created', created.title);
          yield* print('scored', yield* Operation.invoke((yield* Database.resolve('${SCORE_KEY}')), { title: created.title }));
        `,
          EffectDialect,
        );

        expect(output).toEqual('open 2\ncreated Review the PR\nscored 13');
        const tasks = yield* Database.query(Filter.type(Task)).run;
        expect(tasks.find((task) => task.title === 'Write the docs')?.priority).toEqual('Write the docs'.length);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the effect dialect resolves an object by its legacy ECHO DXN as by its URI',
    Effect.fnUntraced(
      function* (_) {
        yield* seedTasks();
        const [task] = yield* Database.query(Filter.type(Task, { title: 'Write the docs' })).run;
        const uri = Obj.getURI(task);
        const legacy = uri.replace(/^echo:\/\/([^/]*)\/(.+)$/, (_, space, id) => `dxn:echo:${space || '@'}:${id}`);
        expect(legacy).toMatch(/^dxn:echo:/);

        const output = yield* runEval(
          `yield* print((yield* Database.resolve('${legacy}')).title, (yield* Database.resolve('${uri}')).title);`,
          EffectDialect,
        );
        expect(output).toEqual('Write the docs Write the docs');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a failing effect in the effect dialect fails the tool call after its output',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult(
          "yield* print('before'); yield* Effect.fail(new ProbeError({ detail: 'nope' }));",
          EffectDialect,
        );
        expect(ok).toBe(false);
        expect(output.startsWith('before\nError:')).toBe(true);
        expect(output).toContain('nope');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the sandbox abandons an evaluation that outruns its timeout',
    Effect.fnUntraced(
      function* (_) {
        const runtime = yield* Effect.context<Database.Service | Operation.Service>();
        const result = yield* Sandbox.inProcess
          .evaluate({
            code: 'await new Promise(() => {});',
            // Nothing is bound: what is under test is the bound, not the API.
            dialect: { ...PlainDialect, bindings: () => ({}) },
            context: { runtime, operations: [], print: () => {} },
            timeout: '20 millis',
          })
          .pipe(Effect.result);

        expect(Result.isFailure(result)).toBe(true);
        expect(Result.isFailure(result) && result.failure.message).toContain('abandoned');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  //
  // The agent, running in code mode — every dialect, same scenarios, same assertions.
  //

  describe.each(DIALECTS)('$name dialect', ({ dialect }) => {
    it.effect(
      'queries and changes objects by writing code',
      Effect.fnUntraced(
        function* (_) {
          yield* seedTasks();
          const session = yield* AgentService.createSession();
          yield* session.submitPrompt(
            `Every task of type ${TASK_TYPENAME} whose title mentions docs must be closed: set its status to "done". ` +
              'Then tell me how many tasks are done in total.',
          );
          yield* session.waitForCompletion();

          const tasks = yield* Database.query(Filter.type(Task)).run;
          const byTitle = new Map(tasks.map((task) => [task.title, task.status]));
          expect(byTitle.get('Write the docs')).toEqual('done');
          // The agent was asked to close one task, not to touch the rest.
          expect(byTitle.get('Fix the build')).toEqual('open');
          expect(yield* feedText(session.feed)).toContain('2');
        },
        Effect.provide(agentTestLayer(dialect)),
        TestHelpers.provideTestContext,
      ),
      { timeout: LanguageModelFixture.isUpdateEnabled() ? 120_000 : 30_000 },
    );

    it.effect(
      'invokes a skill operation from inside the sandbox',
      Effect.fnUntraced(
        function* (_) {
          scored.length = 0;
          yield* seedTasks();
          const session = yield* AgentService.createSession({ skills: [ScoreSkill] });
          yield* session.submitPrompt(
            `Score every open task of type ${TASK_TYPENAME} and store each score on the task's priority field. ` +
              'Then tell me which task scored highest.',
          );
          yield* session.waitForCompletion();

          // That each open task was scored, not that nothing else was: the model is free to re-run
          // its code, or to probe the operation with inputs of its own, neither of which is the
          // behaviour under test.
          expect(scored).toContain('Write the docs');
          expect(scored).toContain('Fix the build');
          const tasks = yield* Database.query(Filter.type(Task)).run;
          const priorities = new Map(tasks.map((task) => [task.title, task.priority]));
          expect(priorities.get('Write the docs')).toEqual('Write the docs'.length);
          expect(priorities.get('Fix the build')).toEqual('Fix the build'.length);
          expect(yield* feedText(session.feed)).toContain('Write the docs');

          // The call reaches the feed still an eval, labelled: after the title the model gave it, which wins over the
          // operation its code invoked (see `labelEvalCall`), or after that operation when it gave none.
          const messages = yield* TrajectoryStore.messages(session.feed);
          const calls = messages.flatMap((message) =>
            message.blocks.filter(
              (block): block is ContentBlock.ToolCall => block._tag === 'toolCall' && block.name === EVAL_TOOL_NAME,
            ),
          );
          expect(calls.every((call) => (call.displayName ?? '').length > 0)).toBe(true);
          expect(calls.every((call) => !('operationName' in call))).toBe(true);
        },
        Effect.provide(agentTestLayer(dialect)),
        TestHelpers.provideTestContext,
      ),
      { timeout: LanguageModelFixture.isUpdateEnabled() ? 120_000 : 30_000 },
    );
  });
});

// No model in the loop, so not tagged `model-fixture`: this runs with every test run.
describe('code mode records the operations an eval ran', () => {
  it.effect(
    'on both dialects, keyed by the eval call, including what ran before a failure',
    Effect.fnUntraced(
      function* (_) {
        const runtime = yield* Effect.context<Database.Service | Operation.Service | Process.ManagerService>();
        const evaluations: Runner.Evaluation[] = [];
        const call = Effect.fnUntraced(function* (dialect: Dialect, toolCallId: string, code: string) {
          const toolkit = makeEvalToolkit({
            dialect,
            sandbox: Sandbox.inProcess,
            runtime,
            operations: [ScoreOperation],
            onEvaluated: (evaluation) => evaluations.push(evaluation),
          });
          return yield* callTool(yield* toolkit.handlers, {
            _tag: 'toolCall',
            toolCallId,
            name: EVAL_TOOL_NAME,
            input: JSON.stringify({ title: 'Run the program', code }),
            providerExecuted: false,
          });
        });

        // The plain dialect reaches the operation through its tool path; the program then fails.
        yield* call(PlainDialect, 'plain', "print(await ops.score({ title: 'abc' })); throw new Error('boom');");
        // The Effect dialect reaches it through `Operation.invoke`, which goes to the runtime's `Operation.Service`.
        yield* call(
          EffectDialect,
          'effect',
          `const Score = yield* Database.resolve('${SCORE_KEY}');\nyield* print(yield* Operation.invoke(Score, { title: 'abcd' }));`,
        );

        // `invokePromise` on the same service is recorded too, and once: it does not go through the wrapped `invoke`.
        yield* call(
          EffectDialect,
          'promise',
          `const Score = yield* Database.resolve('${SCORE_KEY}');\nconst service = yield* Operation.Service;\n` +
            `const outcome = yield* Effect.promise(() => service.invokePromise(Score, { title: 'abcde' }));\n` +
            'yield* print(outcome.data);',
        );

        expect(evaluations.map(({ toolCallId, invocations }) => ({ toolCallId, invocations }))).toEqual([
          { toolCallId: 'plain', invocations: [{ operationKey: SCORE_KEY }] },
          { toolCallId: 'effect', invocations: [{ operationKey: SCORE_KEY }] },
          { toolCallId: 'promise', invocations: [{ operationKey: SCORE_KEY }] },
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

// No model in the loop, so not tagged `model-fixture`: it runs with every `moon run :test`.
describe('code mode types', () => {
  it.effect(
    'make finds a type the registry lacks through the type sources',
    Effect.fnUntraced(
      function* (_) {
        class Note extends Type.makeObject<Note>(DXN.make(NOTE_TYPENAME, '0.1.0'))(
          Schema.Struct({ title: Schema.String }),
        ) {}
        const { db } = yield* Database.Service;
        const graph = db.graph;
        if (!(graph instanceof HypergraphImpl)) {
          throw new Error('The test database is not backed by echo-client.');
        }
        const asked: string[] = [];
        const unregister = graph.registerRegistrySource({
          resolve: async (uri) => {
            asked.push(String(uri));
            return DXN.isDXN(uri) && DXN.getName(uri) === NOTE_TYPENAME ? Note : undefined;
          },
        });
        yield* Effect.addFinalizer(() => Effect.sync(unregister));

        const output = yield* runEval(`
          const note = await make('${NOTE_TYPENAME}', { title: 'Plan' });
          await add(note);
          await flush();
          print('notes:', (await query('${NOTE_TYPENAME}')).length);
        `);
        expect(output).toEqual('notes: 1');
        expect(asked).toEqual([String(DXN.make(NOTE_TYPENAME))]);

        // The source added the type to the registry, so a second `make` does not ask it again: on EDGE each ask is
        // an RPC to the registry service.
        yield* runEval(`await make('${NOTE_TYPENAME}', { title: 'Again' });`);
        expect(asked).toHaveLength(1);

        const unknown = yield* runEvalResult(`await make('com.example.type.unknown', {});`);
        expect(unknown).toEqual({ output: 'Error: Unknown object type: com.example.type.unknown', ok: false });

        // Not a valid typename: the same typed failure, not a defect.
        const invalid = yield* runEvalResult(`await make('com.example.type.note#ABC123', {});`);
        expect(invalid).toEqual({ output: 'Error: Unknown object type: com.example.type.note#ABC123', ok: false });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

// No model in the loop, so not tagged `model-fixture`: it runs with every `moon run :test`.
describe('code mode output', () => {
  it.effect(
    'console output reaches the model, on both dialects',
    Effect.fnUntraced(
      function* (_) {
        expect(
          yield* runEval(
            "console.log('one', 1); print('two'); console.info('three'); console.warn('four'); console.error({ five: 5 });" +
              ' console.dir({ six: 6 }, { depth: null });',
          ),
          // `dir` prints its value only, not the formatting options after it.
        ).toEqual('one 1\ntwo\nthree\nfour\n{\n  "five": 5\n}\n{\n  "six": 6\n}');
        expect(
          yield* runEval("console.log('one'); yield* print('two'); console.debug('three');", EffectDialect),
        ).toEqual('one\ntwo\nthree');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a program that printed and returned nothing says it ran',
    Effect.fnUntraced(
      function* (_) {
        // The operation it ran is named, so a model reading the empty result does not run it again.
        const { output, ok } = yield* runEvalResult('const score = await ops.score({ title: "abc" });');
        expect(ok).toBe(true);
        expect(output).toMatch(/^No output: the code ran without error but printed nothing\. Print the values/);
        expect(output).toContain(`It ran ${SCORE_KEY}; what they did is done, so do not run them again.`);
        expect(yield* runEval('return null;')).toEqual('null');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "search finds a passage of a skill's resource through ECHO's full-text query, with the code that reads it whole",
    Effect.fnUntraced(
      function* (_) {
        yield* registerCodeModeSkill;
        const { output, ok } = yield* runEvalResult("yield* print(yield* search('relation sourceOf'));", EffectDialect);
        expect(ok).toBe(true);
        expect(output).toContain(`of skill \`${CodeModeSkill.key}\``);
        expect(output).toContain('sourceOf');
        expect(output).toMatch(/yield\* read\('org\.dxos\.skill\.codeMode', '(queries|database)\.md'\)/);
        expect(yield* runEval("yield* print(yield* search('zebra'));", EffectDialect)).toContain('Nothing matches');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a guessed module helper fails naming what does exist',
    Effect.fnUntraced(
      function* (_) {
        const { output, ok } = yield* runEvalResult('yield* print(Obj.getDXN({}));', EffectDialect);
        expect(ok).toBe(false);
        expect(output).toContain(
          "`Obj.getDXN` does not exist. An object's id is `obj.id` and its URI `Obj.getURI(obj)`.",
        );
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'every result the model reads, failed or not, ends saying the program state is gone',
    Effect.fnUntraced(
      function* (_) {
        const runtime = yield* Effect.context<Database.Service | Operation.Service | Process.ManagerService>();
        const toolkit = makeEvalToolkit({
          dialect: PlainDialect,
          sandbox: Sandbox.inProcess,
          runtime,
          operations: [],
        });
        const call = (code: string) =>
          Effect.gen(function* () {
            return yield* callTool(yield* toolkit.handlers, {
              _tag: 'toolCall',
              toolCallId: 'trailer',
              name: EVAL_TOOL_NAME,
              input: JSON.stringify({ title: 'Run the program', code }),
              providerExecuted: false,
            });
          });
        const ran = yield* call("print('hello');");
        expect(String(ran.result)).toContain(STATE_TRAILER);
        const failed = yield* call("throw new Error('boom');");
        expect(failed.error).toMatch(/boom[\s\S]*\[The program has ended/);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'Database.load takes an object it is handed and Ref.make a reference, and either says what else it got',
    Effect.fnUntraced(
      function* (_) {
        yield* seedTasks();
        // An operation's output holds objects and references; models load the one and wrap the other.
        const handed = yield* runEval(
          [
            `const [task] = yield* Database.query(Filter.type('${TASK_TYPENAME}')).run;`,
            'const ref = Ref.make(task);',
            'yield* print((yield* Database.load(task)) === task, Ref.make(ref) === ref, (yield* Database.load(ref)) === task);',
          ].join('\n'),
          EffectDialect,
        );
        expect(handed).toEqual('true true true');

        const load = yield* runEvalResult('yield* Database.load(undefined);', EffectDialect);
        expect(load.ok).toBe(false);
        expect(load.output).toContain('`Database.load` takes a Ref, such as a `Ref<…>` field; this is undefined.');
        // A skill's `instructions` is a template whose `source` is the Ref; the model loads the template.
        const wrapped = yield* runEvalResult(
          [
            `const [task] = yield* Database.query(Filter.type('${TASK_TYPENAME}')).run;`,
            'yield* Database.load({ inputs: [], source: Ref.make(task) });',
          ].join('\n'),
          EffectDialect,
        );
        expect(wrapped.ok).toBe(false);
        expect(wrapped.output).toContain('this is an object. Its `.source` is a Ref: load that.');
        // A helper that does not exist, as a model wrote it: it failed reading `.uri` of undefined.
        const resolve = yield* runEvalResult('yield* Database.resolve(Obj.getDXN);', EffectDialect);
        expect(resolve.ok).toBe(false);
        expect(resolve.output).toContain('`Database.resolve` takes a DXN or URI string, or a Ref; this is undefined.');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
