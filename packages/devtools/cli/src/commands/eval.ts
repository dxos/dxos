//
// Copyright 2026 DXOS.org
//

import * as Args from 'effect/cli/Argument';
import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Console from 'effect/Console';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Stdio from 'effect/Stdio';
import * as Stream from 'effect/Stream';

import {
  type Dialect,
  EffectDialect,
  PlainDialect,
  describeTypes,
  evaluate,
  projectOperations,
} from '@dxos/agent-code-mode';
import { OpaqueToolkit } from '@dxos/ai';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppActivationEvents from '@dxos/app-toolkit/AppActivationEvents';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { ToolExecutionServices } from '@dxos/assistant';
import { CommandConfig, Common, withTypes } from '@dxos/cli-util';
import { ClientService } from '@dxos/client';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import { Database, Entity, Obj } from '@dxos/echo';

import { CliError } from '../util/errors.ts';
import {
  chatLayer,
  operationHandlers,
  skillRegistry,
  spaceBrokerLayer,
  toolkits,
  types,
  workerSandbox,
} from '../util/index.ts';
import { dedupeOperations } from './mcp/local-server.ts';

/** Keyed by the name each dialect reports in traces, so the flag names the dialect the same way. */
const DIALECTS = {
  effect: EffectDialect,
  plain: PlainDialect,
} as const satisfies Record<string, Dialect>;

/**
 * The handlers the CLI curates plus those the enabled plugins contribute, as `dx mcp serve` serves them, so a plugin
 * enabled with `dx plugin enable` is in a program's reach.
 */
const contributedHandlers = Effect.gen(function* () {
  const manager = yield* Capability.get(Capabilities.PluginManager);
  // Building the command tree only fires `Startup`; operation handlers default to `Idle` and skill definitions to
  // `AssistantStart`.
  yield* manager.activate(ActivationEvents.Idle);
  yield* manager.activate(AppActivationEvents.AssistantStart);
  const capabilities = yield* Capability.Service;
  const merged = OperationHandlerSet.merge(operationHandlers, ...capabilities.getAll(Capabilities.OperationHandler));
  // One handler per key, the curated one first: a tool name two operations claim resolves to neither.
  return OperationHandlerSet.make(...dedupeOperations(yield* merged.handlers));
});

/** What `projectOperations` resolves skill tools through: the same services `dx chat` runs its tools with. */
const toolExecutionLayer = (handlers: OperationHandlerSet.OperationHandlerSet) =>
  ToolExecutionServices.pipe(
    Layer.provideMerge(OpaqueToolkit.providerLayer(OpaqueToolkit.merge(...toolkits))),
    Layer.provideMerge(OperationHandlerSet.provide(handlers)),
  );

/**
 * Runs a program against a space in the same dialect a code-mode agent writes for its `eval` tool,
 * so an agent driving the CLI writes the code it would write in Composer and reads back the same text.
 */
export const evaluateCommand = Command.make(
  'eval',
  {
    code: Args.String('code').pipe(
      Args.withDescription('The program, as the body the eval tool takes. Pass "-" (or nothing) to read stdin.'),
      Args.optional,
    ),
    file: Options.File('file', { mustExist: true }).pipe(
      Options.withDescription('Read the program from a file.'),
      Options.withAlias('f'),
      Options.optional,
    ),
    spaceId: Common.spaceId.pipe(Options.optional),
    dialect: Options.Literals('dialect', ['effect', 'plain']).pipe(
      Options.withDescription('The language the program is written in; Composer agents use "effect".'),
      Options.withDefault('effect'),
    ),
    skills: Options.String('skill').pipe(
      Options.withDescription('Skill whose operations the program may invoke; repeatable. Defaults to every skill.'),
      Options.withAlias('b'),
      Options.atLeast(0),
    ),
    instructions: Options.Boolean('instructions').pipe(
      Options.withDescription("Print the dialect's API reference (the agent's system prompt section) and exit."),
      Options.withDefault(false),
    ),
    maxOutput: Options.Int('max-output').pipe(
      Options.withDescription('Characters of printed output returned before it is truncated.'),
      Options.optional,
    ),
  },
  Effect.fn(function* ({ code, file, dialect: dialectName, skills: skillKeys, instructions, maxOutput }) {
    const { json } = yield* CommandConfig;
    const dialect = DIALECTS[dialectName];
    const operations = yield* projectOperations(yield* resolveSkills(skillKeys)).pipe(
      Effect.provide(toolExecutionLayer(yield* contributedHandlers)),
    );

    const { db } = yield* Database.Service;
    const own = dialect.skill?.();
    if (instructions) {
      // A dialect with its own skill states the API there, which code mode puts beside these instructions.
      return yield* writeDrained(
        [
          dialect.instructions({ operations, types: describeTypes(db.registry.list()) }),
          own?.instructions.source.target?.content,
        ]
          .filter((part) => part !== undefined)
          .join('\n\n'),
      );
    }

    // Registered as for an agent's turn, so that a program can `read` the documents the instructions point to.
    if (own !== undefined && db.registry.getByURI(Skill.registryURI(Skill.getKey(own))) === undefined) {
      db.registry.add(Skill.registryEntities(own));
    }

    const program = yield* readProgram(code, file);
    // The text the eval tool hands a model, put together the same way: a script process on a worker thread, against
    // the space this command opened.
    const { ok, output } = yield* evaluate({
      code: program,
      dialect,
      sandbox: workerSandbox(yield* ClientService.client),
      runtime: (yield* Effect.context<Database.Service | Operation.Service>()).pipe(
        Context.add(Process.ManagerService, yield* Capability.get(Capabilities.ProcessManager)),
      ),
      operations,
      ...(Option.isSome(maxOutput) ? { maxOutput: maxOutput.value } : {}),
    }).pipe(
      Effect.match({
        onSuccess: (output) => ({ ok: true, output }),
        onFailure: (output) => ({ ok: false, output }),
      }),
    );

    if (json) {
      yield* Console.log(JSON.stringify({ ok, output }, null, 2));
    } else {
      yield* Console.log(output);
    }

    // After printing, so a failed flush cannot swallow output the program already produced.
    yield* Database.flush();

    if (!ok) {
      // The output above already carries the error; failing only sets the exit code.
      return yield* Effect.fail(new CliError({ message: 'Evaluation failed.' }));
    }
  }),
).pipe(
  Command.withDescription(
    'Run a program against a space in the code-mode dialect agents use for their eval tool, and print its output.',
  ),
  Command.provide(({ spaceId }) =>
    Layer.unwrap(
      Effect.map(contributedHandlers, (functions) =>
        Layer.provideMerge(spaceBrokerLayer, chatLayer({ provider: 'edge', spaceId, functions })),
      ),
    ),
  ),
  Command.provideEffectDiscard(() => withTypes(...types)),
);

/** The program from the argument, the file, or stdin, in that order. */
const readProgram = Effect.fnUntraced(function* (code: Option.Option<string>, file: Option.Option<string>) {
  if (Option.isSome(code) && code.value !== '-') {
    return code.value;
  }
  if (Option.isSome(file)) {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs.readFileString(file.value);
  }
  const stdio = yield* Stdio.Stdio;
  if (yield* stdio.stdinIsTerminal) {
    return yield* Effect.fail(
      new CliError({ message: 'No program: pass it as an argument, with --file, or on stdin.' }),
    );
  }
  return yield* stdio.stdin.pipe(Stream.decodeText(), Stream.mkString);
});

/** The curated and plugin-contributed skills named by key, or all of them when none is named. */
const resolveSkills = Effect.fnUntraced(function* (keys: readonly string[]) {
  const capabilities = yield* Capability.Service;
  const curated = skillRegistry.list().filter((entity): entity is Skill.Skill => Obj.instanceOf(Skill.Skill, entity));
  const curatedKeys = new Set(curated.map((skill) => Entity.getMeta(skill)?.key));
  const available = [
    ...curated,
    ...capabilities
      .getAll(AppCapabilities.SkillDefinition)
      .filter((definition) => !curatedKeys.has(String(definition.key)))
      .map((definition) => definition.make()),
  ];
  if (keys.length === 0) {
    return available;
  }
  const keyOf = (skill: Skill.Skill) => Entity.getMeta(skill)?.key;
  const unknown = keys.filter((key) => !available.some((skill) => keyOf(skill) === key));
  if (unknown.length > 0) {
    return yield* Effect.fail(
      new CliError({
        message: `Unknown skill: ${unknown.join(', ')}. Available: ${available.map(keyOf).join(', ')}`,
      }),
    );
  }
  return available.filter((skill) => keys.includes(keyOf(skill) ?? ''));
});

/**
 * Writes `text` to stdout and waits until it is handed off: the CLI exits as soon as the command ends, which cut the
 * instructions off at 128 KiB in CI, before the skill they end with.
 */
const writeDrained = (text: string): Effect.Effect<void> =>
  Effect.callback<void>((resume) => {
    process.stdout.write(`${text}\n`, () => resume(Effect.void));
  });
