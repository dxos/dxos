//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Operation from '@dxos/compute/Operation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, Feed, Filter, Obj, Order, Query, Ref, Relation, Type, URI } from '@dxos/echo';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { DXN } from '@dxos/keys';
import { trim } from '@dxos/util';

import { takeAttachments } from './attachments.ts';
import { type HintSyntax, makeDescriber } from './describe.ts';
import {
  type BindingsContext,
  type Dialect,
  type InstructionsContext,
  type LookupOperation,
  NO_OPERATIONS,
  type SandboxOperation,
  printingConsole,
  renderOperation,
  renderTypes,
} from './Dialect.ts';
import { toObjectURI } from './refs.ts';
import * as CodeModeSkill from './skill/CodeModeSkill.ts';

/**
 * The repo's own ECHO API, written as an Effect program: `yield* Database.query(Filter.type(...)).run`.
 *
 * The bet is that a model writes better code against the API the codebase already documents and
 * that its training has seen than against a facade invented for it — and that whatever it writes
 * transfers to code a human would commit. The cost is that `Effect.gen`/`yield*` is a lot of
 * ceremony for "list the open tasks", and that live objects and module namespaces in scope pin this
 * dialect to an in-process `Sandbox` (see the note there).
 *
 * The model's code is the body of an `Effect.gen`, so `yield*` is available without it having to
 * remember the wrapper. Types and operations are both reached by DXN through `Database.resolve`. The API reference is
 * code mode's own skill, stated in every turn, and the detailed reference is that skill's resources, which the model
 * finds with `search` and reads with `read` rather than in the prompt.
 */
export const EffectDialect: Dialect = {
  name: 'effect',
  database: true,
  skill: CodeModeSkill.make,
  skillInstructions: (key) => `yield* read('${key}')`,
  lookupOperations: true,

  // Named only: `search` gives an operation's input.
  operations: (operations) =>
    [renderOperationNames(operations), renderEffectTools(operations)].filter((part) => part !== '').join('\n\n'),

  wrap: (code) => `return await runEffect(Effect.gen(function* () {\n${code}\n}));`,

  bindings: ({ runtime, operations, lookupOperation, skills, print, attach }: BindingsContext) => {
    const describe = makeDescriber({ syntax: EFFECT_HINTS, skills });
    // A print built without `yield*` runs when the program ends: told nothing printed, a model runs it all again.
    const unyielded = new Set<Effect.Effect<void>>();
    const printEffect = (...values: unknown[]): Effect.Effect<void> => {
      const effect: Effect.Effect<void> = Effect.suspend(() => {
        unyielded.delete(effect);
        // Taken before `describe`, which renders every value as text and would print a file as its bytes.
        return Effect.forEach(takeAttachments(values, attach), describe).pipe(
          Effect.map((lines) => print(...lines)),
          Effect.provideContext(runtime),
        );
      });
      unyielded.add(effect);
      return effect;
    };
    const run = RuntimeProvider.runPromise(Effect.succeed(runtime));
    return {
      // The namespaces the code is written against, exactly as a module would import them.
      Effect,
      Database: { ...Database, resolve: resolveWith(operations, lookupOperation), load },
      // A type named by its typename alone (`'org.dxos.type.document'`), as printed objects name it, filters as its DXN.
      Filter: {
        ...Filter,
        type: (input: Parameters<typeof Filter.type>[0], props?: Parameters<typeof Filter.type>[1]) =>
          Filter.type(typeof input === 'string' && !input.includes(':') ? URI.make(`dxn:${input}`) : input, props),
      },
      Query,
      Order,
      Obj,
      Relation,
      Feed,
      // Operations return references, and code wraps what it is handed: a reference made of one is that reference.
      Ref: {
        ...Ref,
        make: (target: Ref.Ref<Obj.Unknown> | Parameters<typeof Ref.make>[0]) =>
          Ref.isRef(target) ? target : Ref.make(target),
      },
      Type,
      DXN,
      Operation,
      // A service no operation exposes: found by key with `ServiceBroker.query`, or named by a `Context` tag in-process.
      Context,
      ServiceBroker,
      // A tool with no operation behind it, such as an MCP server's, is called by its name instead.
      Tools: Object.fromEntries(
        operations.flatMap((operation) =>
          operation.definition ? [] : [[operation.name, (input: unknown = {}) => operation.invoke(input)]],
        ),
      ),

      // Described against the code's own database, so a printed object carries the relations, children
      // and referrers around it — what the model cannot see by reading its fields.
      print: printEffect,
      console: printingConsole(print),

      // Run on the host, through the Skill Manager's operations: the documentation is in the host's registry and
      // space, which a sandbox in a worker does not hold.
      search: (query: unknown) =>
        typeof query === 'string'
          ? search(query).pipe(Effect.provideContext(runtime))
          : Effect.fail(
              new ArgumentError({ message: `\`search\` takes words as a string; this is ${describeKind(query)}.` }),
            ),
      read: (key: unknown, resource?: unknown) =>
        typeof key === 'string' && (resource === undefined || typeof resource === 'string')
          ? Operation.invoke(SkillManagerSkill.Operations.ReadSkill, {
              key,
              ...(resource === undefined ? {} : { resource }),
            }).pipe(Effect.provideContext(runtime))
          : Effect.fail(
              new ArgumentError({ message: '`read` takes a skill key and, optionally, a resource name, as strings.' }),
            ),

      /** Supplied by `wrap`, not by the model: runs its program against the turn's services. */
      // Scoped, so a service the program resolves through the broker is released when the program ends.
      runEffect: <A, E>(effect: Effect.Effect<A, E>) =>
        run(
          effect.pipe(
            Effect.ensuring(Effect.suspend(() => Effect.forEach([...unyielded], (left) => left))),
            Effect.scoped,
          ),
        ),
    };
  },

  instructions: ({ operations, types }: InstructionsContext) => trim`
    ## Code mode

    How to write the code, and the API in scope, are the Code mode skill's instructions below.

    ${renderTypes(types, ({ dxn }) => dxn, '`yield* search(words)`, words in the type or field names: a type comes with its fields')}

    ${operations.some((operation) => operation.definition) ? EFFECT_OPERATIONS : NO_OPERATIONS}

    ${renderEffectTools(operations)}
  `,
};

/** The code a printed object's hints show, in this dialect: each fetches the group it counts. */
const EFFECT_HINTS: HintSyntax = {
  relations: (id, relation, direction) =>
    `yield* Database.query(Query.select(Filter.id('${id}')).${direction === 'out' ? 'sourceOf' : 'targetOf'}('${relation}')).run`,
  children: (id) => `yield* Database.query(Query.select(Filter.id('${id}')).children()).run`,
  referrers: (id, type, field) =>
    `yield* Database.query(Query.select(Filter.id('${id}')).referencedBy('${type}'${field === undefined ? '' : `, '${field}'`})).run`,
};

/** The key an operation is resolved and documented under: its own DXN, as `Operation.meta.key` holds it. */
const operationKey = (definition: Operation.Definition.Any): string => String(definition.meta.key);

/**
 * `Database.resolve`, answering the turn's bound operations itself: a definition is code that lives
 * with its handler rather than an entity the registry holds, so the registry cannot resolve one.
 * Every other DXN — a type, an object — goes to the real resolver. A key it cannot find, or finds only as a stored
 * operation record, is then asked of `lookupOperation`, which knows the operations of a skill enabled since the
 * evaluation began.
 */
const resolveWith = (operations: readonly SandboxOperation[], lookupOperation?: LookupOperation) => {
  // Keyed without the `dxn:` prefix: the Skill Manager reports an operation by its registry key, which may omit it.
  const definitions = new Map(
    operations.flatMap(({ definition }) =>
      definition ? [[bareKey(operationKey(definition)), definition] as const] : [],
    ),
  );
  return (ref: URI.URI | Ref.Ref<Obj.Unknown>, schema?: Type.AnyEntity) => {
    if (typeof ref !== 'string' && !Ref.isRef(ref)) {
      return Effect.fail(
        new ArgumentError({
          message: `\`Database.resolve\` takes a DXN or URI string, or a Ref; this is ${describeKind(ref)}.`,
        }),
      );
    }
    const definition = typeof ref === 'string' ? definitions.get(bareKey(ref)) : undefined;
    if (definition !== undefined) {
      return Effect.succeed(definition);
    }
    const target = typeof ref === 'string' ? URI.make(toObjectURI(ref) ?? ref) : ref;
    const resolved = schema === undefined ? Database.resolve(target) : Database.resolve(target, schema);
    // `Database.resolve` neither asks the type sources (EDGE's published types) nor finds a versionless type DXN.
    const entity =
      typeof target === 'string' && DXN.isDXN(target)
        ? Effect.gen(function* () {
            const { db } = yield* Database.Service;
            const type = yield* Effect.tryPromise(() => resolveTypeOf(db, target)).pipe(
              Effect.orElseSucceed(() => undefined),
            );
            return type !== undefined && schema === undefined ? type : yield* resolved;
          })
        : resolved;
    if (typeof ref !== 'string' || schema !== undefined || lookupOperation === undefined) {
      return entity;
    }
    const lookup = lookupOperation(bareKey(ref));
    return entity.pipe(
      Effect.matchCauseEffect({
        // The original failure, not the lookup's miss, is what tells the model what it named wrong.
        onFailure: (cause) =>
          lookup.pipe(
            Effect.flatMap((found) => (found === undefined ? Effect.failCause(cause) : Effect.succeed(found))),
          ),
        // A space that stores its operations answers with the stored record, which `Operation.invoke` cannot run.
        onSuccess: (value): Effect.Effect<unknown> =>
          Obj.instanceOf(Operation.PersistentOperation, value)
            ? lookup.pipe(Effect.map((found) => found ?? value))
            : Effect.succeed(value),
      }),
    );
  };
};

/**
 * A type by its DXN, from the registry or the type sources; a DXN without a version (as operation inputs and printed
 * objects name types) is the newest version registered.
 */
export const resolveTypeOf = async (db: Database.Database, uri: URI.URI): Promise<unknown> => {
  const resolved = await db.graph.createRefResolver({ context: { space: db.spaceId } }).resolveType?.(uri);
  if (resolved !== undefined || !DXN.isDXN(uri) || DXN.getVersion(uri) !== undefined) {
    return resolved;
  }
  const typename = DXN.getName(uri);
  return db.registry
    .list()
    .filter((entity): entity is Type.AnyEntity => Type.isType(entity) && Type.getTypename(entity) === typename)
    .sort((left, right) =>
      Type.getVersion(right).localeCompare(Type.getVersion(left), undefined, { numeric: true }),
    )[0];
};

const bareKey = (key: string): string => key.replace(/^dxn:/, '');

/** `Database.load`, which also takes an object, since operation outputs hold objects and code loads what it gets. */
const load = <T>(ref: Ref.Ref<T> | T, options?: Parameters<typeof Database.load>[1]) =>
  Ref.isRef(ref)
    ? Database.load(ref, options)
    : Obj.isObject(ref)
      ? Effect.succeed(ref)
      : Effect.fail(
          new ArgumentError({
            message: `\`Database.load\` takes a Ref, such as a \`Ref<…>\` field; this is ${describeKind(ref)}.${refFieldsHint(ref)}`,
          }),
        );

/** A value code passed that a binding cannot take: the model's mistake, reported as one rather than as a defect. */
class ArgumentError extends Schema.TaggedError<ArgumentError>('ArgumentError')('ArgumentError', {
  message: Schema.String,
}) {}

/** Names the Ref fields of a wrapper such as a skill's `instructions` template, which a model loads instead of its `source`. */
const refFieldsHint = (value: unknown): string => {
  if (typeof value !== 'object' || value === null) {
    return '';
  }
  const fields = Object.entries(value).flatMap(([field, inner]) => (Ref.isRef(inner) ? [`\`.${field}\``] : []));
  return fields.length === 0
    ? ''
    : ` Its ${fields.join(', ')} ${fields.length === 1 ? 'is a Ref' : 'are Refs'}: load that.`;
};

const describeKind = (value: unknown): string =>
  value === null || value === undefined ? String(value) : `${typeof value === 'object' ? 'an' : 'a'} ${typeof value}`;

/** The Skill Manager's lookups by DXN: the model guesses one it is told only by tool name. */
const ENABLE_SKILLS = String(SkillManagerSkill.Operations.EnableSkills.meta.key);
const QUERY_TYPES = String(SkillManagerSkill.Operations.QueryTypes.meta.key);
const ASK_TO_ENABLE_PLUGIN = String(SkillManagerSkill.Operations.AskToEnablePlugin.meta.key);

const EFFECT_OPERATIONS = trim`
  ### Operations

  Skills describe their capabilities as tools; here they are operations, not listed in this prompt.
  Find one with \`yield* search(words)\`: an operation comes with its DXN, the skills' tool name and its input; one of a skill not enabled yet comes with that skill, which the
  Skill Manager's \`${ENABLE_SKILLS}\` (\`{ keys }\`) enables. Then run it: \`yield* Operation.invoke(yield* Database.resolve('<dxn>'), input)\`. Pass an object or
  \`Ref.make(obj)\` where the input takes one, never an id or a URI string. In an output, a typename is
  that object and a \`Ref<typename>\` a reference. Prefer plain \`Obj\`/\`Database\` code when it does
  the job, except to create an object whose type lists \`skills\` (\`${QUERY_TYPES}\`): create it with that skill's
  operation, which also makes the objects it owns.
`;

/** Operations by tool name and DXN, for a notice that more became available: `search` gives their inputs. */
const renderOperationNames = (operations: readonly SandboxOperation[]): string =>
  operations
    .flatMap(({ name, definition }) => (definition ? [`- \`${name}\` — \`${operationKey(definition)}\``] : []))
    .join('\n') +
  (operations.some(({ definition }) => definition) ? '\n\n`yield* search(name)` gives their inputs.' : '');

/** The tools no operation backs, which `Tools` binds by name; nothing when there are none. */
const renderEffectTools = (operations: readonly SandboxOperation[]): string => {
  const tools = operations.filter((operation) => !operation.definition);
  return tools.length === 0
    ? ''
    : trim`
      ### Tools

      The conversation's MCP servers add these. They are NOT tools here either: each is an effect on
      \`Tools\`, taking one argument matching its input schema, and a failed call fails the program.

      ${tools.map((tool) => renderOperation(tool, (name) => `yield* Tools[${JSON.stringify(name)}](input)`)).join('\n')}
    `;
};

/**
 * What `search` returns: the host's search, as text the model prints, each hit with the code that goes further — reads
 * the whole document, enables the skill, or calls the operation. An operation hidden in code mode is left out: this
 * dialect changes objects itself, so `Database.resolve` does not find it.
 */
const search = (query: string): Effect.Effect<string, never, Operation.Service> =>
  Operation.invoke(SkillManagerSkill.Operations.Search, { query }).pipe(
    Effect.map((found) => found.filter((hit) => !(hit.kind === 'operation' && hit.hiddenInCodeMode))),
    Effect.map((hits) =>
      hits.length === 0
        ? `Nothing matches ${JSON.stringify(query)}; try other words.`
        : hits.map(renderHit).join('\n\n'),
    ),
    // A host without the Skill Manager's handlers has no documentation to search; say so rather than fail the program.
    Effect.catchCause(() => Effect.succeed('Search is not available here.')),
  );

const renderHit = (hit: SkillManagerSkill.Operations.SearchHit): string => {
  switch (hit.kind) {
    case 'resource':
      return trim`
        [${hit.resource ?? 'instructions'} of skill \`${hit.key}\`${hit.enabled || hit.key === CodeModeSkill.key ? '' : ', not enabled'}] whole: \`yield* read(${JSON.stringify(hit.key)}${hit.resource === undefined ? '' : `, ${JSON.stringify(hit.resource)}`})\`
        ${hit.passage ?? ''}
      `;
    case 'operation':
      return [
        `[operation] \`${hit.key}\`${hit.tool ? ` (\`${hit.tool}\`)` : ''} — ${hit.description ?? hit.name ?? ''}`,
        ...(hit.input === undefined ? [] : [`  input: ${hit.input}`]),
        `  run: \`yield* Operation.invoke(yield* Database.resolve('${hit.key}'), input)\`` +
          (hit.enabled ? '' : ` once skill \`${hit.skill}\` is enabled (\`${ENABLE_SKILLS}\`)`),
      ].join('\n');
    case 'skill':
      return (
        `[skill] \`${hit.key}\` — ${hit.name}${hit.description ? `: ${hit.description}` : ''} ` +
        `(${hit.enabled ? 'enabled' : hit.agentCanEnable ? 'not enabled; you may enable it' : 'not enabled'}) ` +
        `read: \`yield* read('${hit.key}')\``
      );
    case 'type':
      return [
        `[type] \`${hit.key}\` (${hit.description}) — \`yield* Database.resolve('${hit.key}')\``,
        ...(hit.fields ? [`  fields: ${hit.fields}`] : []),
      ].join('\n');
    case 'plugin':
      return [
        `[plugin] \`${hit.key}\` — ${hit.name ?? hit.key}${hit.description ? `: ${hit.description}` : ''} (not enabled)`,
        ...(hit.tags && hit.tags.length > 0 ? [`  tags: ${hit.tags.join(', ')}`] : []),
        `  ask the user to enable it: \`yield* Operation.invoke(yield* Database.resolve('${ASK_TO_ENABLE_PLUGIN}'), { plugin: '${hit.key}' })\`, ` +
          'then put the `prompt` it returns in your reply',
      ].join('\n');
  }
};
