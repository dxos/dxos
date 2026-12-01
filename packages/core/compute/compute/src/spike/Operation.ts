//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

// Spike: an operation as an ECHO entity of a custom kind (see OPERATION-ENTITY.mdl).
// One value serves as the in-code definition, the registry entry and the stored record.

import * as Context from 'effect/Context';
import * as Pipeable from 'effect/Pipeable';
import * as Schema from 'effect/Schema';

import { Annotation, Entity, JsonSchema, Ref, Type } from '@dxos/echo';
import { getProxyTarget } from '@dxos/echo/internal';
import { DXN, EntityId } from '@dxos/keys';
import { Text } from '@dxos/schema';

// The spike sits beside the module it replaces, so the two cannot share the name.
// eslint-disable-next-line @dxos/rules/import-as-namespace
import * as Legacy from '../Operation.ts';

/** Name of the entity kind; stored as `system.kind`. */
export const KIND = 'operation';

/** A snippet the operation carries, or a `Text` object it points at; either way the operation owns it. */
export const ScriptBody = Schema.Struct({
  kind: Schema.Literal('script'),
  dialect: Legacy.ScriptDialect,
  code: Schema.optional(Schema.String),
  source: Schema.optional(Ref.Ref(Text.Text)),
  /** Wall-clock bound on one run, in milliseconds. */
  timeout: Schema.optional(Schema.Number),
});
export type ScriptBody = Schema.Schema.Type<typeof ScriptBody>;

/** Agent instructions the operation runs as a prompt. */
export const InstructionsBody = Schema.Struct({
  kind: Schema.Literal('instructions'),
  text: Ref.Ref(Text.Text),
});
export type InstructionsBody = Schema.Schema.Type<typeof InstructionsBody>;

/**
 * What runs when the operation is invoked, when that is data rather than code.
 * Absent for a handler operation, whose code the runtime finds by the operation's key.
 */
export const Body = Schema.Union([ScriptBody, InstructionsBody]);
export type Body = Schema.Schema.Type<typeof Body>;

/** The stored form of an operation: everything about it that is data. */
const Stored = Schema.Struct({
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  icon: Schema.optional(Schema.String),
  inputSchema: Schema.optional(JsonSchema.JsonSchema),
  outputSchema: Schema.optional(JsonSchema.JsonSchema),
  serviceKeys: Schema.optional(Schema.Array(Schema.String)),
  executionMode: Schema.optional(Schema.Literals(['sync', 'async'])),
  body: Schema.optional(Body),
});
type Stored = Schema.Schema.Type<typeof Stored>;

/**
 * What a definition declared in code holds beyond its data: the schemas as written and the service
 * tags. Kept beside the entity, never stored; a definition loaded from a database has none and
 * derives the same members from its data.
 */
type Source = {
  readonly input: Schema.Codec<any, any, never, never>;
  readonly output: Schema.Codec<any, any, never, never>;
  readonly services: readonly Context.Key<any, unknown>[];
  readonly types: readonly Type.AnyEntity[];
};

const sources = new WeakMap<object, Source>();

const sourceOf = (operation: object): Source | undefined => sources.get(getProxyTarget(operation) ?? operation);

const FUNCTION_META_KEY = 'org.dxos.service.function';

/**
 * The definition of an operation: an ECHO entity of kind `operation`.
 *
 * It has the shape definitions have always had (so everything that takes a definition takes it)
 * plus its stored data. Declared in code it lives in the registry and is addressed by its key DXN;
 * added to a database it is addressed by id. Both are the same type, and both are what a query for
 * {@link Definition} returns. Code is not part of it: see {@link WithHandler}.
 */
export interface Definition<I = any, O = any, S = any>
  extends Legacy.Definition<I, O, S>, Omit<Stored, 'executionMode'>, Type.KindInstance {}

export declare namespace Definition {
  export type Any = Definition<any, any, any>;
  export type Input<T extends Any> = Legacy.Definition.Input<T>;
  export type Output<T extends Any> = Legacy.Definition.Output<T>;
  export type Services<T extends Any> = Legacy.Definition.Services<T>;
}

type Any = Definition.Any;

/**
 * A definition with the code that runs it, bound in this process.
 *
 * This is a plain value, not an entity: code cannot be stored or replicated, so it has no place in
 * ECHO. It carries the definition's members, so it is invoked and registered in a handler set like
 * a definition, and `definition` is the entity to store, query or reference.
 */
export type WithHandler<Def extends Any = Any> = Legacy.Definition<
  Definition.Input<Def>,
  Definition.Output<Def>,
  Definition.Services<Def>
> & {
  readonly definition: Def;
  readonly handler: Legacy.Handler<
    Definition.Input<Def>,
    Definition.Output<Def>,
    any,
    Definition.Services<Def> | Legacy.Service
  >;
};

/**
 * The meta-type of definitions: what `Ref.Ref(...)`, `Filter.type(...)` and `Query.type(...)` take.
 * ECHO stores and hydrates its instances; every member below is derived here, in compute.
 */
export const Definition: Type.Kind<Any> = Type.makeKind<Any>(DXN.make('org.dxos.type.operation', '0.1.0'), {
  kind: KIND,
  members: {
    [Legacy.DefinitionTypeId]: { get: () => ({}) },
    input: {
      get: (operation: Stored) =>
        sourceOf(operation)?.input ??
        (operation.inputSchema ? JsonSchema.toEffectSchema(operation.inputSchema) : Schema.Unknown),
    },
    output: {
      get: (operation: Stored) =>
        sourceOf(operation)?.output ??
        (operation.outputSchema ? JsonSchema.toEffectSchema(operation.outputSchema) : Schema.Unknown),
    },
    services: {
      get: (operation: Stored) =>
        sourceOf(operation)?.services ?? (operation.serviceKeys ?? []).map((key) => Context.Service(key)),
    },
    types: { get: (operation: Stored) => sourceOf(operation)?.types ?? [] },
    meta: {
      get: (operation: Stored & Entity.Unknown): Legacy.Definition.Any['meta'] => {
        const meta = Entity.getMeta(operation);
        return {
          key: DXN.tryMake(meta.key ?? '') ?? DXN.make(meta.key ?? operation.name ?? 'unknown'),
          version: meta.version,
          name: operation.name,
          description: operation.description,
          icon: operation.icon,
          deployedId: meta.keys.find((key) => key.source === FUNCTION_META_KEY)?.id,
          annotations: meta.annotations,
        };
      },
    },
    pipe: {
      get: (operation: object) =>
        function pipe() {
          // eslint-disable-next-line prefer-rest-params
          return Pipeable.pipeArguments(operation, arguments);
        },
    },
  },
})(Stored);

/** Whether `value` is a definition entity (declared in code or loaded from a database). */
export const isDefinition = (value: unknown): value is Any => Entity.isEntity(value) && value[Entity.KindId] === KIND;

/** Whether `value` is a definition with code bound to it. */
export const isWithHandler = (value: unknown): value is WithHandler =>
  typeof value === 'object' && value !== null && 'handler' in value && 'definition' in value;

/** Whether the operation's body is a script, which a runtime runs rather than finding a handler for. */
export const isScript = (operation: Any): operation is Any & { readonly body: ScriptBody } =>
  operation.body?.kind === 'script';

/** Whether the operation's body is agent instructions. */
export const isInstructions = (operation: Any): operation is Any & { readonly body: InstructionsBody } =>
  operation.body?.kind === 'instructions';

type MakeProps = Legacy.Props<any, any> & { readonly body?: Body };

const build = (props: MakeProps, source: Source, options: { static: boolean }): Any => {
  const key = props.meta.key.toString().replace(/^dxn:/, '');
  const version = props.meta.version ?? '0.0.0';
  const operation = Entity.make(Definition, {
    [Entity.Meta]: {
      key,
      version,
      keys: props.meta.deployedId ? [{ source: FUNCTION_META_KEY, id: props.meta.deployedId }] : [],
      annotations: props.meta.annotations ?? {},
    },
    // Module-scope declarations must not reach the RNG (workerd forbids it), as for a static type.
    id: options.static ? EntityId.deterministic(key, version) : EntityId.random(),
    name: props.meta.name,
    description: props.meta.description,
    icon: props.meta.icon,
    serviceKeys: source.services.map((service) => service.key),
    executionMode: props.executionMode ?? 'async',
    body: props.body,
  });
  const target = getProxyTarget<object>(operation);
  sources.set(target, source);
  // The JSON schemas are part of the stored form but cost a schema walk each, so a declaration pays
  // for them on first read (or when it is stored), not at module load.
  for (const [name, schema] of [
    ['inputSchema', source.input],
    ['outputSchema', source.output],
  ] as const) {
    let memo: JsonSchema.JsonSchema | undefined;
    Object.defineProperty(target, name, {
      configurable: true,
      enumerable: true,
      get: () => (memo ??= JsonSchema.toJsonSchema(schema)),
      set: (value: JsonSchema.JsonSchema) => {
        memo = value;
      },
    });
  }
  return operation;
};

/**
 * Declares an operation in code. The result is an entity: add it to a registry to make it
 * discoverable and referable by key, or to a database to store it.
 */
export const make = <const P extends MakeProps>(
  props: P,
): Definition<
  Schema.Schema.Type<P['input']>,
  Schema.Schema.Type<P['output']>,
  Context.Service.Identifier<NonNullable<P['services']>[number]>
> =>
  build(
    props,
    { input: props.input, output: props.output, services: props.services ?? [], types: props.types ?? [] },
    { static: true },
  );

/**
 * Binds code to a definition. The result is a plain value, not an entity (see {@link WithHandler});
 * the definition is unchanged and is what goes in a registry or a database.
 */
export const withHandler =
  <Def extends Any>(handler: WithHandler<Def>['handler']) =>
  (definition: Def): WithHandler<Def> => ({
    [Legacy.DefinitionTypeId]: definition[Legacy.DefinitionTypeId],
    input: definition.input,
    output: definition.output,
    meta: definition.meta,
    executionMode: definition.executionMode,
    types: definition.types,
    services: definition.services,
    pipe() {
      // eslint-disable-next-line prefer-rest-params
      return Pipeable.pipeArguments(this, arguments);
    },
    definition,
    handler,
  });

/**
 * Sets an annotation on a definition. Returns a new entity with the same key, version and id, since
 * a declaration is a shared module-level value and must not change under its other holders.
 */
export const annotate =
  <T>(annotation: Annotation.Annotation<T>, value: T) =>
  <Op extends Any>(operation: Op): Op => {
    const annotations = { ...operation.meta.annotations };
    Annotation.setDictionary(annotations, annotation, value);
    const source = sourceOf(operation);
    return build(
      {
        input: operation.input,
        output: operation.output,
        meta: { ...operation.meta, annotations },
        executionMode: operation.executionMode,
        body: operation.body,
      },
      {
        input: operation.input,
        output: operation.output,
        services: source?.services ?? [],
        types: source?.types ?? [],
      },
      { static: true },
    ) as Op;
  };

type ScriptProps = {
  readonly meta: Legacy.Definition.Any['meta'];
  readonly dialect?: Legacy.ScriptDialect;
  /** The code: a snippet the operation carries, or a `Text` object an editor writes. */
  readonly source: string | Ref.Ref<Text.Text>;
  readonly timeout?: number;
  readonly input?: Schema.Codec<any, any, never, never>;
  readonly output?: Schema.Codec<any, any, never, never>;
};

/**
 * Creates a script operation: an operation whose body is code held as data. This is the whole of
 * what the `Script` object type was: a user script is an operation whose body points at a `Text`.
 */
export const makeScript = (props: ScriptProps): Any =>
  build(
    {
      meta: props.meta,
      input: props.input ?? Schema.Unknown,
      output: props.output ?? Legacy.ScriptResult,
      body: {
        kind: 'script',
        dialect: props.dialect ?? Legacy.ScriptDialects.TypeScript,
        ...(typeof props.source === 'string' ? { code: props.source } : { source: props.source }),
        ...(props.timeout !== undefined ? { timeout: props.timeout } : {}),
      },
    },
    { input: props.input ?? Schema.Unknown, output: props.output ?? Legacy.ScriptResult, services: [], types: [] },
    { static: false },
  );

/** Creates an operation whose body is agent instructions. */
export const makeInstructions = (props: {
  readonly meta: Legacy.Definition.Any['meta'];
  readonly text: Ref.Ref<Text.Text>;
  readonly input?: Schema.Codec<any, any, never, never>;
  readonly output?: Schema.Codec<any, any, never, never>;
}): Any =>
  build(
    {
      meta: props.meta,
      input: props.input ?? Schema.Void,
      output: props.output ?? Schema.Void,
      body: { kind: 'instructions', text: props.text },
    },
    { input: props.input ?? Schema.Void, output: props.output ?? Schema.Void, services: [], types: [] },
    { static: false },
  );
