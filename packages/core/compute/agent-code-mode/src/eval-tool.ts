//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';

import { OpaqueToolkit } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import type { Database } from '@dxos/echo';
import { log } from '@dxos/log';
import { ContentBlock } from '@dxos/types';

import { type Attachment, resolveAttachment, takeAttachments } from './attachments.ts';
import { camelCase } from './dialect-plain.ts';
import type { Dialect, LookupOperation, SandboxOperation } from './Dialect.ts';
import { formatPrinted } from './format.ts';
import * as Sandbox from './Sandbox.ts';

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

/** Characters of printed output returned from one eval call before it is truncated. */
export const DEFAULT_MAX_OUTPUT = 8_000;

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

/** What binds a toolkit to a conversation: the dialect and sandbox to run in, and the turn's output budget. */
export type EvalToolkitOptions = {
  readonly dialect: Dialect;
  readonly sandbox: Sandbox.Sandbox;
  /** Services the sandbox's code runs against — the database, and `Operation.invoke`'s handler. */
  readonly runtime: Context.Context<Database.Service | Operation.Service>;
  readonly operations: readonly SandboxOperation[];
  /** See `BindingsContext.lookupOperation`. */
  readonly lookupOperation?: LookupOperation;
  /** Keys of the skills the conversation has bound; see `BindingsContext.skills`. */
  readonly skills?: readonly string[];
  readonly maxOutput?: number;
  readonly timeout?: Duration.Input;
  /**
   * Told, when an evaluation ends (failed or not), which operations its code ran: an `eval` result says only what the
   * code printed, so this is how the turn records what the call actually did.
   */
  readonly onEvaluated?: (evaluation: Evaluation) => void;
};

/**
 * What one evaluation did: the operations its code ran, in order. A failed evaluation still lists the ones that ran
 * before the failure, since what they did (a message sent, an object written) happened all the same.
 */
export type Evaluation = {
  /** The `eval` call this evaluation answered, when it ran as one. */
  readonly toolCallId?: string;
  readonly code: string;
  readonly invocations: readonly ContentBlock.Invocation[];
};

/** One evaluation, as {@link evaluate} runs it: the program, plus everything that binds it to a workspace. */
export type EvaluateOptions = EvalToolkitOptions & {
  /** The program, in the dialect's own syntax, before the dialect wraps it. */
  readonly code: string;
  /** The `eval` call being answered, reported back in {@link Evaluation}. */
  readonly toolCallId?: string;
};

/**
 * Runs one program exactly as the `eval` tool does, so any other caller (e.g. `dx eval`) answers
 * with the same text the model would have seen: what the code printed, or — failing — what it printed
 * before the throw with the error as the last line.
 */
export const evaluate = (options: EvaluateOptions): Effect.Effect<string, string> =>
  evaluateWithAttachments(options).pipe(Effect.map(({ output }) => output));

/**
 * {@link evaluate}, keeping the files and images the code printed, each read into a `data:` URL the model can be shown
 * (see {@link resolveAttachment}); one that cannot be is replaced by a line in the output saying why.
 */
export const evaluateWithAttachments = Effect.fnUntraced(function* ({
  code,
  dialect,
  sandbox,
  runtime,
  operations,
  lookupOperation,
  skills,
  maxOutput = DEFAULT_MAX_OUTPUT,
  timeout,
  onEvaluated,
  toolCallId,
}: EvaluateOptions) {
  const attached: Attachment[] = [];
  const attach = (attachment: Attachment) => {
    attached.push(attachment);
  };
  const printer = makePrinter(maxOutput, attach);
  const invocations: ContentBlock.Invocation[] = [];
  // Recorded on both paths an operation is reached by: the plain dialect calls `SandboxOperation.invoke` (the tool
  // path, whose handlers hold their own services), while the Effect dialect and the worker sandbox call
  // `Operation.invoke`, which resolves `Operation.Service` from the runtime handed to the sandbox.
  const recorder = makeRecorder(invocations);
  const result = yield* sandbox
    .evaluate({
      code: dialect.wrap(code),
      dialect,
      context: {
        runtime: Context.add(
          runtime,
          Operation.Service,
          recordingService(Context.get(runtime, Operation.Service), recorder),
        ),
        operations: recordInvocations(operations, recorder),
        ...(lookupOperation !== undefined ? { lookupOperation } : {}),
        skills,
        print: printer.print,
        attach,
      },
      timeout,
    })
    .pipe(Effect.result, Effect.ensuring(Effect.sync(() => onEvaluated?.({ toolCallId, code, invocations }))));

  if (Result.isFailure(result)) {
    // A tool failure reaches the model as a failed result, not a failed turn, so it can still
    // read the message and write different code.
    log.info('code-mode evaluation failed', { dialect: dialect.name, message: result.failure.message });
    printer.fail(
      `Error: ${conciseError(result.failure.message)}${hintFor(result.failure.message)}${keptHint(invocations)}`,
    );
    return yield* Effect.fail(printer.output());
  }

  if (result.success !== undefined && printer.isEmpty()) {
    // A program that printed nothing but produced a value: show the value rather than nothing.
    printer.print(result.success);
  }

  if (printer.isEmpty()) {
    const ran = ranOperations(invocations);
    printer.print(
      ran.length === 0
        ? NO_OUTPUT
        : `${NO_OUTPUT} It ran ${ran.join(', ')}; what they did is done, so do not run them again.`,
    );
  }

  const attachments: Attachment[] = [];
  for (const resolved of yield* Effect.forEach(attached, (attachment) => resolveAttachment(attachment))) {
    if (typeof resolved === 'string') {
      printer.fail(resolved);
    } else {
      attachments.push(resolved);
    }
  }
  return { output: printer.output(), attachments } satisfies EvaluationOutput;
});

/**
 * The toolkit a code-mode turn hands the model: one `eval` tool over the turn's dialect and
 * sandbox. Rebuilt per turn, since a skill enabled mid-request changes what the operations are.
 *
 * `runner` is how the turn reaches another runtime: given one, every call becomes a
 * `Operation.ScriptRequest` — the model's code as an inline script in the turn's dialect — and the
 * runner decides where it runs. Without one the code is evaluated here, against `sandbox`.
 */
export const makeEvalToolkit = (
  options: EvalToolkitOptions & {
    /**
     * The runner for one `eval` call. Per call rather than per turn, so the evaluation it runs still
     * reports which call it answered (`Evaluation.toolCallId`) — what the turn files its operations under.
     */
    readonly runner?: (call: { readonly toolCallId?: string }) => Operation.ScriptRunner;
  },
): OpaqueToolkit.OpaqueToolkit =>
  OpaqueToolkit.make(
    EvalToolkitDefinition,
    EvalToolkitDefinition.toLayer({
      [EVAL_TOOL_NAME]: ({ code }: { code: string }, { toolCallId }) =>
        (options.runner !== undefined
          ? runThroughRunner(options.runner({ toolCallId }), options, code)
          : evaluateWithAttachments({ ...options, code, toolCallId })
        ).pipe(Effect.map(toEvalResult), Effect.mapError(withStateTrailer)),
    }),
  );

/** Records each operation call into one evaluation's list: its key, and the first line of its failure if it failed. */
type Recorder = {
  /** Records the call `effect` makes once it settles. */
  readonly effect: (operationKey: string) => <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  /** Records a call that reported its outcome as `invokePromise` does. */
  readonly outcome: (operationKey: string, outcome: { readonly error?: Error }) => void;
};

/** Which operations ran, not what they returned: serializing every output (a query's) would cost each call. */
const makeRecorder = (invocations: ContentBlock.Invocation[]): Recorder => {
  // The first line names the failure; the rest is a trace no reader of the history needs.
  const record = (operationKey: string, error?: string) =>
    invocations.push(error === undefined ? { operationKey } : { operationKey, error: error.split('\n')[0] });
  return {
    effect: (operationKey) => (effect) =>
      effect.pipe(
        Effect.tap(() => Effect.sync(() => record(operationKey))),
        Effect.tapCause((cause) => Effect.sync(() => record(operationKey, Cause.pretty(cause)))),
      ),
    outcome: (operationKey, { error }) => record(operationKey, error?.message),
  };
};

/**
 * The operations, each recording its calls as it runs. Only an operation-backed call is recorded: an MCP tool has no
 * key a reader of the history could match.
 */
const recordInvocations = (operations: readonly SandboxOperation[], recorder: Recorder): SandboxOperation[] =>
  operations.map((operation) => {
    const operationKey = operation.definition && String(operation.definition.meta.key);
    return operationKey === undefined
      ? operation
      : { ...operation, invoke: (input: unknown) => operation.invoke(input).pipe(recorder.effect(operationKey)) };
  });

/**
 * `service`, recording each operation invoked through it. Both of its invoking methods are wrapped, and each call is
 * recorded once: the original `invokePromise` runs through the original service, not through the `invoke` here.
 */
const recordingService = (service: Operation.OperationService, recorder: Recorder): Operation.OperationService => ({
  // Delegated by name rather than spread, which would miss a method a class-based service holds on its prototype.
  schedule: (op, ...args) => service.schedule(op, ...args),
  invoke: (op, ...args) => service.invoke(op, ...args).pipe(recorder.effect(String(op.meta.key))),
  invokePromise: (op, ...args) =>
    service.invokePromise(op, ...args).then((outcome) => {
      recorder.outcome(String(op.meta.key), outcome);
      return outcome;
    }),
});

/**
 * One call answered by a {@link Operation.ScriptRunner}, in the `eval` tool's own terms: the text the
 * model sees, failed when the code failed.
 *
 * A runner failure (no backend for the dialect, a runtime that refused) is reported the same way
 * rather than failing the turn: the model can read it and the conversation survives a misconfigured
 * deployment.
 */
const runThroughRunner = (
  runner: Operation.ScriptRunner,
  options: EvalToolkitOptions,
  code: string,
): Effect.Effect<EvaluationOutput, string> =>
  Effect.suspend(() => {
    const dialect = options.dialect.name;
    if (!Operation.isScriptDialect(dialect)) {
      return Effect.fail(`Error: dialect "${dialect}" cannot be run by a script runner.`);
    }
    return runner
      .run({
        source: Operation.inlineScript(code, { dialect }),
        ...(options.maxOutput !== undefined ? { maxOutput: options.maxOutput } : {}),
      })
      .pipe(
        Effect.flatMap((result) =>
          result.error === undefined
            ? Effect.succeed({ output: result.output, attachments: result.attachments ?? [] })
            : Effect.fail(result.output),
        ),
        Effect.catchTag('ScriptError', (error) => Effect.fail(`Error: ${error.message}`)),
      );
  });

/** How a tool call is shown, where its tool name alone says nothing about what it does. */
export type CallLabel = Pick<ContentBlock.ToolCall, 'displayName' | 'displayIcon'>;

/**
 * Labels an `eval` call after the operations its code invokes, so the call reads as what it does
 * rather than as the one tool every code-mode call goes through. Only the presentational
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

    const code = evalCode(block.input);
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

/** The `code` argument of an eval call. */
const evalCode = (input: string): string => {
  try {
    const parsed: unknown = JSON.parse(input);
    if (typeof parsed === 'object' && parsed !== null && 'code' in parsed && typeof parsed.code === 'string') {
      return parsed.code;
    }
  } catch {}
  return input;
};

/** Earliest index at which one of `names` appears as a whole token, or -1. */
const firstMention = (text: string, names: readonly string[]): number => {
  // A hyphen extends a token, so `create-task` must not match inside `create-task-list`; a trailing
  // dot or colon does too, so a key does not match as the prefix of a longer one.
  const pattern = new RegExp(`(?<![\\w-])(?:${names.map(escapeRegExp).join('|')})(?![\\w.:-])`);
  return text.search(pattern);
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Collects the lines the model's code printed, truncating once the budget is spent. */
const makePrinter = (maxOutput: number, attach: (attachment: Attachment) => void) => {
  const lines: string[] = [];
  let printed = 0;
  let truncated = false;
  return {
    print: (...values: unknown[]): void => {
      // Taken before the budget is checked: a file is not text, so a long log does not cost the model the file.
      const printable = takeAttachments(values, attach);
      if (truncated) {
        return;
      }
      const line = printable.map(formatPrinted).join(' ');
      // The joining newline counts against the budget: a loop printing nothing at all is all
      // separators, which would otherwise grow the buffer without ever spending it.
      const separator = lines.length > 0 ? 1 : 0;
      if (printed + separator + line.length > maxOutput) {
        lines.push(`${line.slice(0, Math.max(0, maxOutput - printed - separator))}\n${truncationWarning(maxOutput)}`);
        truncated = true;
        return;
      }
      printed += separator + line.length;
      lines.push(line);
    },
    /** Past the budget too: a failure the model is not shown reads as code that worked. */
    fail: (message: string): void => {
      lines.push(message);
    },
    isEmpty: () => lines.length === 0,
    output: () => lines.join('\n'),
  };
};

/** Tells the model its output was cut, and how to get what it needs within the cap next time. */
const truncationWarning = (maxOutput: number): string =>
  `[output truncated: an eval result is capped at ${maxOutput} characters and the rest was dropped. ` +
  'Print less — counts, the specific fields you need, or a slice — and run again if you need more.]';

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
