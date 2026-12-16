//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Schema from 'effect/Schema';

import { OpaqueToolkit } from '@dxos/ai';
import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database } from '@dxos/echo';
import { DXN } from '@dxos/keys';
import { ContentBlock } from '@dxos/types';

import { type Attachment, resolveAttachment } from './attachments.ts';
import { camelCase } from './dialect-plain.ts';
import type { Dialect, LookupOperation, SandboxOperation } from './Dialect.ts';
import { DEFAULT_MAX_OUTPUT, makePrinter } from './printer.ts';
import * as Runner from './Runner.ts';
import type * as Sandbox from './Sandbox.ts';
import { type ServiceCall, calledServices, recordServiceCalls } from './service-calls.ts';

/**
 * Said after every result the model reads: a model that reads a program's output as a live session writes its next
 * program against variables the last one defined, and that program fails (`doc is not defined`).
 */
export const STATE_TRAILER =
  '[The program has ended and its state is gone: nothing it defined exists in your next `eval` call. ' +
  'Load again what you need.]';

const withStateTrailer = (output: string): string => `${output}\n\n${STATE_TRAILER}`;

/**
 * What the model is shown for a successful call: the printed text, then any files and images the code printed, which
 * a `ContentBlockResult` carries to the model as content it reads rather than as text.
 */
export type EvalResult = string | ContentBlock.ContentBlockResult;

/** One evaluation's output: the printed text, and the files and images the code printed. */
export type EvaluationOutput = {
  readonly output: string;
  readonly attachments: readonly Attachment[];
};

/** The tool result for an evaluation's output: plain text, unless the code printed a file or an image. */
export const toEvalResult = ({ output, attachments }: EvaluationOutput): EvalResult =>
  attachments.length === 0
    ? withStateTrailer(output)
    : ContentBlock.ContentBlockResult.make({
        content: [ContentBlock.Text.make({ text: withStateTrailer(output) }), ...attachments],
      });

/** The single tool a code-mode agent carries. */
export const EVAL_TOOL_NAME = 'eval';

/** Characters of a failure's message the model is shown; the head says what went wrong. */
const MAX_ERROR_LENGTH = 1_000;

/** Longer than this, one line of a failure is a serialized value (a schema, an AST), not prose. */
const MAX_ERROR_LINE_LENGTH = 300;

/** The one tool a code-mode turn carries: everything the model does, it does by writing code for this. */
export const EvalTool = Tool.make(EVAL_TOOL_NAME, {
  description:
    'Runs code against the workspace and returns whatever that code printed. ' +
    'If the code throws, the call fails with what it printed before the throw, followed by the error. ' +
    'This is the only tool: every read, every write and every operation happens inside it. ' +
    'A file or image the code prints (e.g. what `file.read` returns) is shown to you after the text, as the file itself. ' +
    `Printed output is capped (at ${DEFAULT_MAX_OUTPUT} characters by default) and cut off beyond that, ` +
    'so print the values you need rather than whole objects or long lists.',
  parameters: Schema.Struct({
    // Before `code`, so the model states what the program is for before it writes it.
    title: Schema.String.annotate({
      description:
        'A few words saying what this program does, in the user\'s terms (e.g. "Count mail per company"). ' +
        'The chat shows it as the label of this call.',
    }),
    code: Schema.String.annotate({
      description: 'The program, in the dialect the system prompt describes. Print anything you need to see.',
    }),
  }),
  success: Schema.Union([Schema.String, ContentBlock.ContentBlockResult]),
  /** What the code printed before it failed, with the failure as the last line. */
  failure: Schema.String,
});

/** The toolkit shape, separate from the handler so callers can describe the turn without building one. */
export const EvalToolkitDefinition = Toolkit.make(EvalTool);

/** What binds an evaluation to a workspace: the dialect and sandbox to run in, and the output budget. */
export type EvaluationOptions = {
  readonly dialect: Dialect;
  readonly sandbox: Sandbox.Sandbox;
  readonly operations: readonly SandboxOperation[];
  /** See `BindingsContext.lookupOperation`. */
  readonly lookupOperation?: LookupOperation;
  /** Keys of the skills the conversation has bound; see `BindingsContext.skills`. */
  readonly skills?: readonly string[];
  /** See `Runner.Options.enabledSkills`. */
  readonly enabledSkills?: Effect.Effect<readonly string[]>;
  readonly maxOutput?: number;
  readonly timeout?: Duration.Input;
  /** See `Runner.Options.onEvaluated`. */
  readonly onEvaluated?: (evaluation: Runner.Evaluation) => void;
};

/** What binds a toolkit to a conversation. */
export type EvalToolkitOptions = EvaluationOptions & {
  /**
   * Services the sandbox's code runs against — the database, and `Operation.invoke`'s handler — and the process
   * manager of the turn, which each call's script is spawned through.
   */
  readonly runtime: Context.Context<Database.Service | Operation.Service | Process.ManagerService>;
};

/** One evaluation, as {@link evaluate} runs it: the program, plus everything that binds it to a workspace. */
export type EvaluateOptions = EvalToolkitOptions & {
  /** The program, in the dialect's own syntax, before the dialect wraps it. */
  readonly code: string;
};

/**
 * Runs one program for a caller that is no agent turn (e.g. `dx eval`, an MCP server's `runScript`) exactly as the
 * `eval` tool runs a model's: as a script process spawned through the caller's process manager. Answers with the
 * text the tool shows the model: what the code printed, or — failing — what it printed before the throw with the
 * error as the last line.
 */
export const evaluate = ({ code, ...options }: EvaluateOptions): Effect.Effect<string, string> =>
  runAsProcess(options, code, undefined).pipe(Effect.map(({ output }) => output));

/** Key every `eval` call's script operation carries, which is the key its process is listed under. */
const EVAL_SCRIPT_KEY = DXN.make('org.dxos.operation.codeMode.eval');

/**
 * The toolkit a code-mode turn hands the model: one `eval` tool over the turn's dialect and
 * sandbox. Rebuilt per turn, since a skill enabled mid-request changes what the operations are.
 *
 * Every call runs as a process: the model's code is an inline script in the turn's dialect, spawned
 * as a child of the turn's own process, so a call has a pid, a place in the process tree and an
 * end like any other work the agent delegates. The script runs on the turn's sandbox and against
 * its operations, which the call hands the process as its backend.
 */
export const makeEvalToolkit = (options: EvalToolkitOptions): OpaqueToolkit.OpaqueToolkit =>
  OpaqueToolkit.make(
    EvalToolkitDefinition,
    EvalToolkitDefinition.toLayer({
      [EVAL_TOOL_NAME]: ({ title, code }: { title: string; code: string }, { toolCallId }) =>
        runAsProcess(options, code, toolCallId, title.trim()).pipe(
          Effect.map(toEvalResult),
          Effect.mapError(withStateTrailer),
        ),
    }),
  );

/**
 * One `eval` call: the code runs as a script process, and what the model reads is put together from what that
 * process printed, the value it answered with and the failure it ended in.
 */
const runAsProcess = Effect.fnUntraced(function* (
  options: EvalToolkitOptions,
  code: string,
  toolCallId: string | undefined,
  title?: string,
) {
  const dialect = options.dialect.name;
  if (!Operation.isScriptDialect(dialect)) {
    return yield* Effect.fail(`Error: dialect "${dialect}" cannot be run by a script runner.`);
  }
  const evaluation = captureEvaluation(options.onEvaluated);
  const script = Operation.makeScript({
    meta: { key: EVAL_SCRIPT_KEY, name: EVAL_TOOL_NAME },
    source: Operation.inlineScript(code, { dialect }),
  });
  // The turn's own dialect under its name, since a producer may hand the model a variant of it (extra bindings).
  // Run without the child process's services, so the code's operations stay the turn's: invoked through its
  // operation service, with the conversation and grants the turn holds. Its broker is the exception, bound to
  // the process so the code reaches services only as that process may (and metered there).
  // Each operation the code invokes is stamped with this call, so what its process spends is the call's too.
  const forCall = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    toolCallId === undefined ? effect : effect.pipe(Effect.provideService(Trace.CurrentToolCall, toolCallId));
  const turnOperations = Context.get(options.runtime, Operation.Service);
  const operations = Context.add(options.runtime, Operation.Service, {
    schedule: (op, ...args) => forCall(turnOperations.schedule(op, ...args)),
    invoke: (op, ...args) => forCall(turnOperations.invoke(op, ...args)),
    invokePromise: (op, ...args) => turnOperations.invokePromise(op, ...args),
  });
  const services: ServiceCall[] = [];
  const runner = (runtime?: ScriptRunner.Runtime) =>
    Runner.make({
      ...options,
      runtime:
        runtime === undefined
          ? operations
          : Context.add(
              operations,
              ServiceBroker.ServiceBroker,
              recordServiceCalls(Context.get(runtime.context, ServiceBroker.ServiceBroker), (call) =>
                services.push(call),
              ),
            ),
      operations: options.operations.map((operation) => ({
        ...operation,
        invoke: (input: unknown) => forCall(operation.invoke(input)),
      })),
      dialects: { [dialect]: options.dialect },
      toolCallId,
      onEvaluated: (ran) => evaluation.set({ ...ran, ...(title ? { title } : {}), services: [...services] }),
    });
  const parentThread = yield* Trace.CurrentThread;
  const handle = yield* Context.get(options.runtime, Process.ManagerService)
    .spawn(script, {
      name: EVAL_TOOL_NAME,
      // The code's database's space, which a space's services resolve under when no parent process passes one down.
      environment: { space: Context.get(options.runtime, Database.Service).db.spaceId },
      traceMeta: {
        ...(toolCallId !== undefined ? { toolCallId } : {}),
        ...(parentThread !== undefined ? { parentThread } : {}),
      },
    })
    .pipe(
      // The process's backend for this one spawn: the turn's sandbox and operations, which no runtime-wide backend holds.
      ScriptRunner.withRunner({ run: (request, runtime) => runner(runtime).run(request) }),
    );
  const { output, events } = yield* Process.awaitOutputWithEvents(handle, {
    work: handle.submitInput(undefined),
    eventTypes: [Trace.ScriptPrint],
  }).pipe(
    // A cancelled turn must stop the code it started, which would otherwise run on as a process of its own.
    Effect.onInterrupt(() => handle.terminate()),
  );
  return yield* answer({
    exit: output,
    prints: events.flatMap((event) => (Trace.isOfType(Trace.ScriptPrint, event) ? [event.data] : [])),
    invocations: evaluation.invocations(),
    maxOutput: options.maxOutput,
  });
});

/** Keeps the evaluation a runner reports, for the text built from it, and passes it on to the turn. */
const captureEvaluation = (onEvaluated: EvaluationOptions['onEvaluated']) => {
  let invocations: readonly ContentBlock.Invocation[] = [];
  return {
    set: (evaluation: Runner.Evaluation): void => {
      invocations = evaluation.invocations;
      onEvaluated?.(evaluation);
    },
    invocations: () => invocations,
  };
};

/** One run, as its caller holds it once it has ended. */
export type Run = {
  /** How the run ended: the script's value, or the cause it failed with. */
  readonly exit: Exit.Exit<unknown, unknown>;
  /** What the script printed, in order. */
  readonly prints: readonly Trace.ScriptPrint[];
  /** The operations the code ran, where its runner said. */
  readonly invocations?: readonly ContentBlock.Invocation[];
  /** Budget of a value shown because nothing was printed; what was printed is already within its run's own. */
  readonly maxOutput?: number;
};

/**
 * What a reader of a run is shown: the text the script printed, then the files and images it printed. Fails with
 * that text, the failure as its last line, when the script failed or could not be run: a reader that is a model
 * is meant to read the message and write different code.
 */
export const answer = Effect.fnUntraced(function* ({
  exit,
  prints,
  invocations = [],
  maxOutput = DEFAULT_MAX_OUTPUT,
}: Run): Effect.fn.Return<EvaluationOutput, string> {
  const lines: string[] = [];
  const attached: Attachment[] = [];
  const take = (print: Trace.ScriptPrint) => {
    if (print._tag === 'text') {
      lines.push(print.text);
    } else {
      attached.push(print);
    }
  };
  prints.forEach(take);

  if (Exit.isFailure(exit)) {
    if (Cause.hasInterruptsOnly(exit.cause)) {
      return yield* Effect.interrupt;
    }
    const message = failureMessage(exit.cause);
    // Past the budget too: a failure the model is not shown reads as code that worked.
    lines.push(`Error: ${conciseError(message)}${hintFor(message)}${keptHint(invocations)}`);
    return yield* Effect.fail(lines.join('\n'));
  }

  if (exit.value !== undefined && lines.length === 0) {
    // A program that printed nothing but produced a value: show the value rather than nothing.
    makePrinter(maxOutput, take).print(exit.value);
  }

  if (lines.length === 0) {
    const ran = ranOperations(invocations);
    lines.push(
      ran.length === 0
        ? NO_OUTPUT
        : `${NO_OUTPUT} It ran ${ran.join(', ')}; what they did is done, so do not run them again.`,
    );
  }

  const attachments: Attachment[] = [];
  for (const resolved of yield* Effect.forEach(attached, (attachment) => resolveAttachment(attachment))) {
    if (typeof resolved === 'string') {
      lines.push(resolved);
    } else {
      attachments.push(resolved);
    }
  }
  return { output: lines.join('\n'), attachments };
});

/**
 * The failure's own line out of the text {@link answer} fails with, which is the printed output with the error
 * appended. The whole text when no line names an error, so nothing is lost either way.
 */
export const errorLine = (output: string): string => {
  const line = output
    .split('\n')
    .reverse()
    .find((line) => line.startsWith('Error:'));
  return line ?? output;
};

/**
 * Why a run failed, in the script's own words: the message of the failure the run ended in, wherever in the
 * cause it sits (a script process dies with it; a run that was no process fails with it).
 */
const failureMessage = (cause: Cause.Cause<unknown>): string => {
  const failure = cause.reasons.find(Cause.isFailReason)?.error ?? cause.reasons.find(Cause.isDieReason)?.defect;
  if (typeof failure === 'string') {
    return failure;
  }
  return typeof failure === 'object' && failure !== null && 'message' in failure && typeof failure.message === 'string'
    ? failure.message
    : Cause.pretty(cause);
};

/** How a tool call is shown, where its tool name alone says nothing about what it does. */
export type CallLabel = Pick<ContentBlock.ToolCall, 'displayName' | 'displayIcon'>;

/**
 * Labels an `eval` call after the title the model gave it, else after the operations its code invokes, so the call
 * reads as what it does rather than as the one tool every code-mode call goes through. Only the presentational
 * `displayName`/`displayIcon`: the `operation*` fields stay unset, since the call is still an eval.
 *
 * An operation is found by any name a dialect binds it under — the tool name, its camelCase form, or
 * its key.
 */
export const labelEvalCall =
  (operations: readonly SandboxOperation[]) =>
  (block: ContentBlock.ToolCall): CallLabel | undefined => {
    if (block.name !== EVAL_TOOL_NAME || !block.input) {
      return undefined;
    }
    const { title, code } = evalInput(block.input);
    return withTitle(labelCode(operations, code), title);
  };

/**
 * Labels an evaluation once it has run: after its title where the model gave one, else after the services its code
 * called through the broker, then the operations its code names — a broker call is no operation, so an untitled
 * program whose work is a service call (a paid one, say) is otherwise named after its bookkeeping, or not at all.
 */
export const labelEvaluation =
  (operations: readonly SandboxOperation[]) =>
  (evaluation: Runner.Evaluation): CallLabel | undefined => {
    const label = labelCode(operations, evaluation.code);
    // The title wins here as on the call, since the result's label replaces the call's and the two must not disagree.
    if (evaluation.title) {
      return withTitle(label, evaluation.title);
    }
    const services = calledServices(evaluation.services ?? []);
    if (services.length === 0) {
      return label;
    }
    return { displayName: [...services, ...(label?.displayName ? [label.displayName] : [])].join(', ') };
  };

/**
 * The model's title in place of the operations' names, since it says what the program is for and they only say what
 * it calls; a lone operation's icon is kept, as the title has none.
 */
const withTitle = (label: CallLabel | undefined, title: string | undefined): CallLabel | undefined =>
  title ? { ...label, displayName: title } : label;

const labelCode = (operations: readonly SandboxOperation[], code: string): CallLabel | undefined => {
  const invoked = operations
    .map((operation) => ({ operation, index: firstMention(code, operationNames(operation)) }))
    .filter(({ index }) => index >= 0)
    .sort((left, right) => left.index - right.index)
    .map(({ operation }) => operation);
  if (invoked.length === 0) {
    return undefined;
  }

  // An icon only for a lone operation: a call spanning several has no one operation to picture.
  const icon = invoked.length === 1 ? invoked[0].definition?.meta.icon : undefined;
  return {
    displayName: invoked.map(({ name, definition }) => definition?.meta.name ?? name).join(', '),
    ...(icon && { displayIcon: icon }),
  };
};

const operationNames = ({ name, definition }: SandboxOperation): string[] => {
  const key = definition === undefined ? undefined : String(definition.meta.key);
  // The key with and without `dxn:`, as the plain dialect binds `ops` under both.
  return [name, camelCase(name), ...(key === undefined ? [] : [...new Set([key, key.replace(/^dxn:/, '')])])];
};

/**
 * The `code` and `title` arguments of an eval call. The raw input stands for the code when it is no JSON object (a
 * call still streaming), and the title is absent from calls recorded before eval calls carried one.
 */
const evalInput = (input: string): { code: string; title?: string } => {
  try {
    const parsed: unknown = JSON.parse(input);
    if (typeof parsed === 'object' && parsed !== null && 'code' in parsed && typeof parsed.code === 'string') {
      const title = 'title' in parsed && typeof parsed.title === 'string' ? parsed.title.trim() : '';
      return { code: parsed.code, ...(title ? { title } : {}) };
    }
  } catch {}
  return { code: input };
};

/** Earliest index at which one of `names` appears as a whole token, or -1. */
const firstMention = (text: string, names: readonly string[]): number => {
  // A hyphen extends a token, so `create-task` must not match inside `create-task-list`; a trailing
  // dot or colon does too, so a key does not match as the prefix of a longer one.
  const pattern = new RegExp(`(?<![\\w-])(?:${names.map(escapeRegExp).join('|')})(?![\\w.:-])`);
  return text.search(pattern);
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A pointer past an error whose own message does not say what went wrong. `yield*` on something that
 * is not an effect reads as `(intermediate value) is not iterable`, and is most often a ref loaded as
 * `yield* ref.load` or through a helper that does not exist.
 */
const hintFor = (message: string): string => {
  if (/is not iterable/.test(message)) {
    return '\nHint: `yield*` takes an Effect, and that value is not one. Load a ref with `yield* Database.load(ref)`.';
  }
  const undefinedName = /^(?:ReferenceError: )?(\w+) is not defined/m.exec(message)?.[1];
  if (undefinedName) {
    return `\nHint: each eval call is a fresh program, so \`${undefinedName}\` from an earlier call does not exist here. Resolve or load it again in this call.`;
  }
  if (/Not a valid effect/.test(message)) {
    return '\nHint: a function passed to an Effect combinator (`Effect.catch`, `Effect.flatMap`) must return an Effect: `Effect.succeed(value)`, not the value.';
  }
  const refField = /(\w+): Expected Ref<dxn:([\w.]+)/.exec(message);
  if (refField && /Invalid draft/.test(message)) {
    return `\nHint: \`${refField[1]}\` holds a reference: make or load the ${refField[2]} object first and pass \`Ref.make(object)\`.`;
  }
  if (/reserved word/.test(message)) {
    return '\nHint: `yield*` works only directly in your code, not inside a callback such as `.map((x) => …)`: loop with `for … of` instead. `await` does not work at all: `yield*` an Effect.';
  }
  const effect3Name = /Effect\.(catchAll|catchAllCause|either) is not a function/.exec(message)?.[1];
  if (effect3Name) {
    return `\nHint: this is Effect 4, where \`Effect.${EFFECT_4_NAMES[effect3Name]}\` replaces \`Effect.${effect3Name}\`.`;
  }
  const guessed = /\b((?:Obj|Filter|Query|Database|Ref|Relation|Type|Order)\.\w+) is not a function/.exec(message)?.[1];
  if (guessed) {
    const identity = /^Obj\.get(?:DXN|Dxn|Id|Uri)$/.test(guessed)
      ? " An object's id is `obj.id` and its URI `Obj.getURI(obj)`."
      : '';
    return `\nHint: \`${guessed}\` does not exist.${identity} Look a helper up with \`search\` before you use it.`;
  }
  const missing = /Entity not found: \{"uri":"(dxn:[^"]+)"\}/.exec(message)?.[1];
  if (missing) {
    return "\nHint: resolve a DXN exactly as `search` lists it, a type's with its version (`dxn:org.dxos.type.document:0.1.0`).";
  }
  return '';
};

/** The Effect 3 names a model reaches for, and what Effect 4 calls them. */
const EFFECT_4_NAMES: Record<string, string> = { catchAll: 'catch', catchAllCause: 'catchCause', either: 'result' };

/**
 * What already ran when a program failed. An operation's effects stay, so a model that runs the whole program again
 * repeats them: a second document of the same name.
 */
const keptHint = (invocations: readonly ContentBlock.Invocation[]): string => {
  const ran = ranOperations(invocations);
  return ran.length === 0
    ? ''
    : `\nHint: these operations ran before the failure, and what they did was kept: ${ran.join(', ')}. Check for it before you run them again.`;
};

/** The operations a program ran to completion, each once. */
const ranOperations = (invocations: readonly ContentBlock.Invocation[]): string[] => [
  ...new Set(invocations.flatMap(({ operationKey, error }) => (error === undefined ? [operationKey] : []))),
];

/**
 * What a program that printed nothing and returned nothing is told: an empty result reads as a call that did not run,
 * and a model that runs it again repeats whatever it wrote.
 */
const NO_OUTPUT = 'No output: the code ran without error but printed nothing. Print the values you need to see.';

/**
 * A failure's message cut to what the model can act on.
 *
 * A schema validation error carries its cause chain, and the innermost cause serializes the whole
 * schema — several kilobytes that spend the output budget and the context window while the first
 * line has already named the field that failed.
 */
export const conciseError = (message: string): string => {
  const text = message
    .split('\n')
    .map((line) =>
      line.length > MAX_ERROR_LINE_LENGTH
        ? `${line.slice(0, MAX_ERROR_LINE_LENGTH)}… [${line.length - MAX_ERROR_LINE_LENGTH} characters omitted]`
        : line,
    )
    .join('\n');
  return text.length > MAX_ERROR_LENGTH ? `${text.slice(0, MAX_ERROR_LENGTH)}… [error truncated]` : text;
};
