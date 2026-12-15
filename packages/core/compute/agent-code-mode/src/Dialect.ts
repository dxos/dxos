//
// Copyright 2026 DXOS.org
//

import type * as Context from 'effect/Context';
import type * as Effect from 'effect/Effect';

import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import { ABRIDGED_UNION, type FieldDescription, type TypeDescription, renderFields } from '@dxos/assistant/Describe';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import type { Database } from '@dxos/echo';
import { trim } from '@dxos/util';

import type { Attachment } from './attachments.ts';
import type * as SandboxDocumentation from './SandboxDocumentation.ts';

/**
 * An operation the sandbox exposes, projected from a skill-bound tool.
 */
export type SandboxOperation = {
  /** Name it is bound under, i.e. the tool name derived from the operation key. */
  readonly name: string;
  readonly description?: string;
  /** JSON schema of the operation's input, rendered into the model's API reference. */
  readonly parameters: unknown;
  /**
   * The operation itself, for a dialect that hands the model the real thing to call
   * (`Operation.invoke(definition, input)`). Absent for a tool that is not operation-backed — a
   * provider-defined or MCP tool — which such a dialect cannot express.
   */
  readonly definition?: Operation.Definition.Any;
  /** Runs the operation through the tool path, raising whatever error the tool reported. */
  readonly invoke: (input: unknown) => Effect.Effect<unknown>;
};

/** One field of a registered type, as the model is told about it. */
export type SandboxField = FieldDescription;

/** A type the workspace has registered, as the model is told about it. */
export type SandboxType = TypeDescription;

/**
 * Finds an operation the conversation can call now but that was not bound when the evaluation began — one whose skill
 * the code itself just enabled. Its key is taken with or without `dxn:`; `undefined` when no bound skill provides it.
 */
export type LookupOperation = (key: string) => Effect.Effect<Operation.Definition.Any | undefined>;

/** What a dialect is handed to build its bindings: the ECHO runtime, the skills' operations, and the turn's printer. */
export type BindingsContext = {
  /**
   * Services the sandbox's code runs against: the database it reads and writes, and the operation
   * service `Operation.invoke` resolves a handler through.
   */
  readonly runtime: Context.Context<Database.Service | Operation.Service>;
  readonly operations: readonly SandboxOperation[];
  /**
   * Consulted for an operation `operations` does not hold, so code can call one from a skill it enabled earlier in the
   * same program. Absent where the host cannot re-read the conversation's skills mid-evaluation.
   */
  readonly lookupOperation?: LookupOperation;
  /**
   * Keys of the skills the conversation has bound, so a printed object can say which of the skills its
   * type declares are missing. Absent where the host did not say, in which case none is called missing.
   */
  readonly skills?: readonly string[];
  /**
   * What `search` and `read` run against, fetched on the code's first use of either. Absent where the `runtime` beside
   * the code holds the registry itself.
   */
  readonly documentation?: Effect.Effect<SandboxDocumentation.Sources, SandboxDocumentation.UnavailableError>;
  /** Appends a line to this call's output — the only channel back to the model. */
  readonly print: (...values: unknown[]) => void;
  /**
   * Hands the model a file or image the code printed, after the call's text. Absent where the host cannot carry one, in
   * which case a printed file prints as its fields.
   */
  readonly attach?: (attachment: Attachment) => void;
};

/**
 * What the model writes, and what it writes it against.
 *
 * The dialect owns the three things that have to agree: the names in scope, the prose telling the
 * model about them, and how its code is wrapped into the async function body the `Sandbox`
 * evaluates. Swapping it changes the language the agent programs in without touching the turn loop.
 */
export interface Dialect {
  /** Identifies the dialect in traces and options. */
  readonly name: string;

  /** The API reference rendered into the system prompt, ahead of the skills' own instructions. */
  readonly instructions: (context: InstructionsContext) => string;

  /** Announces operations bound after the system prompt was written. */
  readonly operations: (operations: readonly SandboxOperation[]) => string;

  /**
   * The code that reads one skill's instructions, for a skill key. Given, the producer states each enabled skill by
   * name and description only, keeping long skills out of the system prompt; the code reads them on demand.
   */
  readonly skillInstructions?: (key: string) => string;

  /**
   * The dialect's own skill — how to write its code, with its reference as resources — which the producer states in
   * every turn and registers so `search` finds its resources. Absent where the instructions say it all.
   */
  readonly skill?: () => Skill.Skill;

  /** Wraps the model's code into the body the sandbox evaluates. */
  readonly wrap: (code: string) => string;

  /** Names bound in the code's scope, built per evaluation. */
  readonly bindings: (context: BindingsContext) => Record<string, unknown>;

  /**
   * Whether the code reads and changes objects itself, so the operations marked `Operation.hiddenInCodeMode` are left
   * out of its operations.
   */
  readonly database?: boolean;

  /**
   * Whether its bindings reach an operation through `BindingsContext.lookupOperation`, so the model can be told that a
   * skill it enables is callable in the same program.
   */
  readonly lookupOperations?: boolean;
}

/** What a dialect is handed to write its instructions: the operations and the types the model may name. */
export type InstructionsContext = {
  readonly operations: readonly SandboxOperation[];
  /**
   * The registered types, listed in the types section. Absent in code mode's turns, where the model looks them up with
   * the Skill Manager's `queryTypes`.
   */
  readonly types?: readonly SandboxType[];
};

/**
 * The types section of the API reference, shared by the dialects. `name` renders the identifier a
 * dialect's code names a type by — its typename, or the DXN it resolves — and `lookup` how its code
 * reaches the Skill Manager's type search.
 */
export const renderTypes = (
  types: readonly SandboxType[] | undefined,
  name: (type: SandboxType) => string = ({ typename }) => typename,
  lookup: string = `the Skill Manager's \`${Skill.toolName(SkillManagerSkill.Operations.QueryTypes)}\`, which searches every registered type`,
): string =>
  types === undefined
    ? `### Types\n\nTypes are not listed here: find them, and their fields, with ${lookup}.`
    : types.length === 0
      ? '### Types\n\nNo types are registered.'
      : trim`
      ### Types

      Every registered type and its fields (\`?\` marks an optional field). This is the whole schema —
      do not introspect it further. A \`Ref<typename>\` field holds a reference to another object, not
      the object or its id.${types.some(hasAbridgedUnion) ? ` ${ABRIDGED_UNION_NOTE}` : ''}

      ${types.map((type) => `- \`${name(type)}\`${type.kind === 'relation' ? ' (relation)' : ''} — ${renderFields(type.fields)}`).join('\n')}
    `;

/**
 * Said only when a type has one: the exception to "the whole schema", so the model looks up a variant's fields rather
 * than guessing them.
 */
const ABRIDGED_UNION_NOTE =
  'A union of many tagged variants is shortened to its tags (`{ _tag: "a" | "b" | …, … }`): print an existing value ' +
  "of that type to see a variant's fields before writing one.";

const hasAbridgedUnion = ({ fields }: SandboxType): boolean => fields.some(({ type }) => type.includes(ABRIDGED_UNION));

/**
 * One operation's line in the API reference, `call` rendering the dialect's own call syntax.
 * `input` overrides the tool's JSON schema for a dialect whose call does not go through the tool path, `output`,
 * given, is what the call returns, and `tool`, given, is the tool name the skills' instructions use for it.
 */
export const renderOperation = (
  operation: SandboxOperation,
  call: (name: string) => string,
  input: string = JSON.stringify(operation.parameters),
  output?: string,
  tool?: string,
): string =>
  trim`
    - \`${call(operation.name)}\`${tool === undefined ? '' : ` (\`${tool}\`)`} — ${operation.description ?? 'No description.'}
      input: ${input}
  ` + (output === undefined ? '' : `\n  output: ${output}`);

/**
 * The `console` bound in the code's scope: its output methods print into the call's output, since the model writes
 * `console.log` by habit and the host's console is a channel it never reads. Its other methods stay the host's.
 * A value prints as it is: the Effect dialect's `yield* print` also adds an object's relation hints, which take a query
 * this synchronous call cannot wait for. `workerd/prelude.mjs` repeats this list, since it cannot import it.
 */
export const printingConsole = (print: (...values: unknown[]) => void): Console => ({
  ...console,
  log: print,
  info: print,
  warn: print,
  error: print,
  debug: print,
  // Only the value: the second argument is the host's formatting options.
  dir: (value: unknown) => print(value),
});

/** Shown in place of the operations section when the conversation binds no skills. */
export const NO_OPERATIONS = '### Operations\n\nNo operations are bound to this conversation.';
