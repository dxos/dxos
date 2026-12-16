//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import { expect } from 'vitest';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { callTool } from '@dxos/ai';
import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import type { Database } from '@dxos/echo';
import { Feed } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';

import { EffectDialect } from './dialect-effect.ts';
import { PlainDialect } from './dialect-plain.ts';
import type { SandboxOperation } from './Dialect.ts';
import { EVAL_TOOL_NAME, makeEvalToolkit } from './eval-tool.ts';
import * as Runner from './Runner.ts';
import * as Sandbox from './Sandbox.ts';

const Score = Operation.make({
  meta: { key: DXN.make('com.example.operation.score'), name: 'Score', description: "A title's length." },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Number,
});

const handlers = OperationHandlerSet.make(
  Score.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ title }) {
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

const TestLayer = AssistantTestLayer({
  types: [Feed.Feed, Skill.Skill],
  operationHandlers: [handlers],
  skills: [ScoreSkill],
});

/** Decodes the sandbox's untyped argument against the operation's own input schema. */
const decodeScoreInput = Schema.decodeUnknownSync(Schema.toType(Score.input));

/** The one operation the scripts below call, projected as the sandbox sees it. */
const ScoreOperation: SandboxOperation = {
  name: 'score',
  description: Score.meta.description,
  parameters: {},
  // The real definition, so the effect dialect — which hands the model the operation itself — can resolve it.
  definition: Score,
  invoke: (input: unknown) => Effect.succeed(decodeScoreInput(input).title.length),
};

const runner = Effect.fnUntraced(function* () {
  const runtime = yield* Effect.context<Database.Service | Operation.Service>();
  return Runner.make({ sandbox: Sandbox.inProcess, runtime, operations: [ScoreOperation] });
});

/** Runs `request` as no process: the text the script printed, and how the run ended. */
const collect = Effect.fnUntraced(function* (run: ScriptRunner.ScriptRunner, request: ScriptRunner.Request) {
  const { exit, prints } = yield* ScriptRunner.runCollecting(run, request);
  const failure = Exit.isFailure(exit) ? exit.cause.reasons.find(Cause.isFailReason)?.error : undefined;
  return {
    printed: prints.flatMap((print) => (print._tag === 'text' ? [print.text] : [])).join('\n'),
    value: Exit.isSuccess(exit) ? exit.value : undefined,
    failure,
  };
});

describe('code-mode script runner', () => {
  it.effect(
    'runs an inline snippet in each dialect it serves',
    Effect.fnUntraced(
      function* (_) {
        const run = yield* runner();
        const plain = yield* collect(run, {
          source: Operation.inlineScript("print('scored', await ops.score({ title: 'abc' }));", { dialect: 'plain' }),
        });
        expect(plain.printed).toBe('scored 3');
        expect(plain.failure).toBeUndefined();

        const effect = yield* collect(run, {
          source: Operation.inlineScript(
            `yield* print('scored', yield* Operation.invoke(yield* Database.resolve('${String(Score.meta.key)}'), { title: 'abcd' }));`,
            { dialect: 'effect' },
          ),
        });
        expect(effect.printed).toBe('scored 4');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "answers with the script's value, and prints nothing of its own",
    Effect.fnUntraced(
      function* (_) {
        const run = yield* runner();
        const result = yield* collect(run, {
          source: Operation.inlineScript('return { total: 3 };', { dialect: 'plain' }),
        });
        expect(result.value).toEqual({ total: 3 });
        expect(result.printed).toBe('');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "fails with the script's own failure, after what it printed",
    Effect.fnUntraced(
      function* (_) {
        const run = yield* runner();
        const result = yield* collect(run, {
          source: Operation.inlineScript("print('before'); throw new Error('boom');", { dialect: 'plain' }),
        });
        expect(result.printed).toBe('before');
        expect(Operation.ScriptFailure.is(result.failure) && result.failure.message).toBe('boom');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'fails a dialect code mode does not serve',
    Effect.fnUntraced(
      function* (_) {
        const run = yield* runner();
        const error = yield* run
          .run({ source: Operation.inlineScript('const x = 1;', { dialect: 'typescript' }) })
          .pipe(Effect.flip);
        expect(error._tag).toBe('ScriptError');
        expect(error.message).toContain('typescript');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'honours the request timeout over the runner default',
    Effect.fnUntraced(
      function* (_) {
        const runtime = yield* Effect.context<Database.Service | Operation.Service>();
        const run = Runner.make({ sandbox: Sandbox.inProcess, runtime, operations: [] });
        const result = yield* collect(run, {
          source: Operation.inlineScript('await new Promise(() => {});', { dialect: 'plain' }),
          timeoutMs: 20,
        });
        expect(Operation.ScriptFailure.is(result.failure) && result.failure.message).toContain('abandoned');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "serves exactly the dialects code mode has, and takes a script operation's own source",
    Effect.fnUntraced(
      function* (_) {
        expect(Runner.DIALECTS.plain).toBe(PlainDialect);
        expect(Runner.DIALECTS.effect).toBe(EffectDialect);
        expect(Runner.DIALECTS.typescript).toBeUndefined();

        const operation = Operation.makeScript({
          meta: { key: DXN.make('com.example.script') },
          source: Operation.inlineScript("print('from an operation');", { dialect: 'plain' }),
        });
        const run = yield* runner();
        expect((yield* collect(run, ScriptRunner.request(operation, undefined))).printed).toBe('from an operation');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'evaluates in whichever sandbox it is given, which is what links the worker and workerd backends',
    Effect.fnUntraced(
      function* (_) {
        const seen: string[] = [];
        // Stands in for `WorkerSandbox`/`WorkerdSandbox`: the runner's contract with a sandbox is the
        // wrapped code and the dialect, and neither depends on where that sandbox runs it.
        const recording: Sandbox.Sandbox = {
          evaluate: ({ code, dialect }) =>
            Effect.sync(() => {
              seen.push(`${dialect.name}:${code.includes("print('x')")}`);
              return undefined;
            }),
        };
        const runtime = yield* Effect.context<Database.Service | Operation.Service>();
        const run = Runner.make({ sandbox: recording, runtime, operations: [] });
        yield* collect(run, { source: Operation.inlineScript("print('x')", { dialect: 'plain' }) });
        expect(seen).toEqual(['plain:true']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'an eval call reports which call it was and what it ran',
    Effect.fnUntraced(
      function* (_) {
        const runtime = yield* Effect.context<Database.Service | Operation.Service | Process.ManagerService>();
        const evaluations: Runner.Evaluation[] = [];
        const toolkit = makeEvalToolkit({
          dialect: PlainDialect,
          sandbox: Sandbox.inProcess,
          runtime,
          operations: [ScoreOperation],
          onEvaluated: (evaluation) => evaluations.push(evaluation),
        });
        const result = yield* callTool(yield* toolkit.handlers, {
          _tag: 'toolCall',
          toolCallId: 'call-1',
          name: EVAL_TOOL_NAME,
          input: JSON.stringify({ title: 'Run the program', code: "print(await ops.score({ title: 'abc' }));" }),
          providerExecuted: false,
        });
        expect(result.error).toBeUndefined();
        expect(evaluations.map(({ toolCallId, invocations }) => ({ toolCallId, invocations }))).toEqual([
          { toolCallId: 'call-1', invocations: [{ operationKey: String(Score.meta.key) }] },
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'an effect program resolves a service no operation exposes through the service broker',
    Effect.fnUntraced(
      function* (_) {
        const Greeter = Context.Service<{ readonly greet: (name: string) => string }>('com.example/Greeter');
        const base = yield* Effect.context<Database.Service | Operation.Service>();
        // As a session process holds them: its own broker, and the scope its services live in.
        const runtime = Context.merge(
          base,
          Context.make(
            ServiceBroker.ServiceBroker,
            ServiceBroker.fromContext(Context.make(Greeter, { greet: (name) => `hello ${name}` })),
          ).pipe(Context.add(Scope.Scope, yield* Effect.scope)),
        );
        const run = Runner.make({ sandbox: Sandbox.inProcess, runtime, operations: [] });
        const result = yield* collect(run, {
          source: Operation.inlineScript(
            "const greeter = yield* ServiceBroker.get(Context.Service('com.example/Greeter'));\nyield* print(greeter.greet('eval'));",
            { dialect: 'effect' },
          ),
        });
        expect(result.failure).toBeUndefined();
        expect(result.printed).toBe('hello eval');
      },
      Effect.scoped,
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
