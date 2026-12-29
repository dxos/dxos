//
// Copyright 2024 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Effectable from 'effect/Effectable';
import * as Equal from 'effect/Equal';
import * as Hash from 'effect/Hash';
import * as Option from 'effect/Option';
import * as Pipeable from 'effect/Pipeable';
import type * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';
import * as SchemaIssue from 'effect/SchemaIssue';
import * as SchemaTransformation from 'effect/SchemaTransformation';
import type * as Types from 'effect/Types';

import { Event } from '@dxos/async';
import { type CustomInspectFunction, inspectCustom } from '@dxos/debug';
import { EncodedReference } from '@dxos/echo-protocol';
import * as SchemaAST from '@dxos/effect/SchemaAST';
import { assertArgument, invariant } from '@dxos/invariant';
import { DXN, EFK, EID, EntityId, type URI } from '@dxos/keys';

import * as Database from '../../Database.ts';
import type * as EchoError from '../../Error.ts';
import type * as Type from '../../Type.ts';
import {
  ReferenceAnnotationId,
  getSchemaURI,
  getTypeAnnotation,
  getTypeIdentifierAnnotation,
} from '../Annotation/annotations.ts';
import {
  ANY_OBJECT_TYPENAME,
  ANY_OBJECT_VERSION,
  type AnyEntity,
  type AnyProperties,
  type UnknownTypeSchema,
  getStaticTypeSchema,
} from '../common/types/index.ts';
import { SelfURIId } from '../common/types/model-symbols.ts';
import { type JsonSchemaType } from '../JsonSchema/index.ts';
import * as RefAtoms from './atoms.ts';
import { isTargetDeleted } from './utils.ts';

/**
 * The `$id` and `$ref` fields for an ECHO reference schema.
 */
export const JSON_SCHEMA_ECHO_REF_ID = '/schemas/echo/ref';

/**
 * The `$ref` a reference property points at; a union reference, which names several types, points
 * at any object.
 */
const getReferenceRef = (property: JsonSchemaType): string | undefined => {
  const { $id, reference: { schema: { $ref, anyOf } = {} } = {} } = property;
  if ($id !== JSON_SCHEMA_ECHO_REF_ID) {
    return undefined;
  }
  return $ref ?? (anyOf !== undefined ? DXN.make(ANY_OBJECT_TYPENAME, ANY_OBJECT_VERSION) : undefined);
};

export const getSchemaReference = (property: JsonSchemaType): { typename: string } | undefined => {
  const $ref = getReferenceRef(property);
  if ($ref) {
    const parsed = DXN.tryMake($ref);
    const typename = parsed ? DXN.getName(parsed) : undefined;
    return typename ? { typename } : undefined;
  }
};

/**
 * The reference target as a DXN, preserving the version that {@link getSchemaReference} drops.
 */
export const getSchemaReferenceDXN = (property: JsonSchemaType): DXN.DXN | undefined => {
  const $ref = getReferenceRef(property);
  return $ref ? DXN.tryMake($ref) : undefined;
};

/**
 * The types a union reference property names, or undefined for a reference to a single type.
 */
export const getSchemaReferenceTargets = (property: JsonSchemaType): DXN.DXN[] | undefined => {
  const { $id, reference: { schema: { anyOf } = {} } = {} } = property;
  if ($id !== JSON_SCHEMA_ECHO_REF_ID || anyOf === undefined) {
    return undefined;
  }
  return anyOf.flatMap(({ $ref }) => ($ref !== undefined ? (DXN.tryMake($ref) ?? []) : []));
};

export const createSchemaReference = (typename: string): Types.DeepMutable<JsonSchemaType> => {
  return {
    $id: JSON_SCHEMA_ECHO_REF_ID,
    reference: {
      schema: {
        $ref: DXN.make(typename),
      },
    },
  };
};

/**
 * Runtime type-info for a reference extracted from effect AST.
 */
export type RefereneAST = {
  /**
   * Typename of linked schema.
   */
  typename: string;

  /**
   * Version of linked schema.
   */
  version: string;
};

export const getReferenceAst = (ast: SchemaAST.AST): RefereneAST | undefined => {
  const reference = SchemaAST.getAnnotation<{ typename: string; version: string }>(ast, ReferenceAnnotationId);
  if (ast._tag !== 'Declaration' || !reference) {
    return undefined;
  }
  return { typename: reference.typename, version: reference.version };
};

/**
 * The types a union reference schema names, or undefined for a reference to a single type (whose
 * one target {@link getReferenceAst} reports).
 */
export const getReferenceTargetsAst = (ast: SchemaAST.AST): readonly RefereneAST[] | undefined =>
  SchemaAST.getAnnotation<{ targets?: readonly RefereneAST[] }>(ast, ReferenceAnnotationId)?.targets;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const RefTypeId: unique symbol = Symbol.for('@dxos/echo/internal/Ref') as any;

/**
 * Reference Schema.
 */
export interface RefSchema<T extends AnyEntity> extends Schema.Codec<Ref<T>, EncodedReference> {}

/**
 * Type of the `Ref` function and extra methods attached to it.
 */
export interface RefFn {
  // A reference target is a `Type.AnyEntity` entity (the canonical Option B
  // input) or one of the well-known "any object" / "any relation" branded
  // schemas (`Obj.Unknown` / `Relation.Unknown`). Arbitrary raw schemas are
  // rejected.
  //
  // Referencing a type-kind entity (a meta-schema, e.g. `Type.Type`) yields a
  // reference to a stored schema record; its loaded target is any registered
  // entity (`Type.AnyEntity`), since a stored object/relation schema is itself a
  // `Type.Type` record. Referencing an object/relation type yields a reference
  // to an instance of that type.
  /**
   * A reference to an instance of any of several object types, built from the union of their
   * schemas (`Schema.Union([Type.getSchema(A), Type.getSchema(B)])`): the decoded ref is typed as the
   * union of instances, and which one it is, is the target's own type.
   */
  <const Members extends ReadonlyArray<Schema.Top>>(
    schema: Schema.Union<Members>,
  ): RefSchema<Extract<Members[number]['Type'], AnyEntity>>;
  <S extends Type.AnyEntity | UnknownTypeSchema<any, any> = Type.AnyEntity>(
    schema: S,
  ): RefSchema<
    S extends Type.AnyType
      ? Type.AnyEntity
      : S extends Type.AnyObj | Type.AnyRelation
        ? Type.InstanceType<S>
        : S extends UnknownTypeSchema<infer A, any>
          ? A
          : never
  >;

  /**
   * @returns True if the object is a reference.
   */
  isRef: (obj: unknown) => obj is Ref<any>;

  /**
   * @returns True if the reference points to the given object id. A ref to a row of a mounted source holds no id,
   * so it matches only once its target is loaded.
   */
  hasEntityId: (id: EntityId) => (ref: Ref<any>) => boolean;

  /**
   * @returns True if the schema is a reference schema.
   */
  isRefSchema: (schema: Schema.Codec<any, any>) => schema is RefSchema<any>;

  /**
   * @returns True if the schema AST is a reference schema.
   */
  isRefSchemaAST: (ast: SchemaAST.AST) => boolean;

  /**
   * Constructs a reference that points to the given object.
   */
  // TODO(burdon): Narrow to Obj.Unknown?
  make: <T extends AnyEntity>(object: T) => Ref<T>;

  /**
   * Constructs a reference that points to the object specified by the provided URI
   * (either an `echo:` EID for an object reference or a `dxn:` DXN for a type reference).
   */
  fromURI: (uri: URI.URI) => Ref<any>;
}

/**
 * Schema builder for references.
 */
export const Ref: RefFn = (input: any): RefSchema<any> => {
  if (Schema.isSchema(input) && SchemaAST.isUnion(input.ast) && 'members' in input && Array.isArray(input.members)) {
    return createEchoUnionReferenceSchema(
      input.members.map((member: unknown) => {
        const schema = getStaticTypeSchema(member) ?? member;
        assertArgument(Schema.isSchema(schema), 'schema', 'Union members must be ECHO schemas');
        const annotation = getTypeAnnotation(schema);
        assertArgument(annotation != null, 'schema', 'Union members must be ECHO schemas');
        return { typename: annotation.typename, version: annotation.version };
      }),
    );
  }

  // `Type.Type` entities carry their source schema on the hidden slot; the
  // branded `Obj.Unknown` / `Relation.Unknown` schemas are used directly.
  const schema = getStaticTypeSchema(input) ?? input;
  assertArgument(Schema.isSchema(schema), 'schema', 'Must call with an instance of effect-schema');
  const annotation = getTypeAnnotation(schema);
  if (annotation == null) {
    throw new Error('Reference target must be an ECHO schema.');
  }

  return createEchoReferenceSchema(getTypeIdentifierAnnotation(schema), annotation.typename, annotation.version);
};

/**
 * Disposition of a deleted target, mirroring the query option of the same name.
 */
export type LoadOptions = {
  deleted?: 'exclude' | 'include';
};

/**
 * Represents materialized reference to a target.
 * This is the data type for the fields marked as ref.
 */
export interface Ref<T> extends Pipeable.Pipeable {
  /**
   * Target URI (either an `echo:` EID for an object reference or a `dxn:` DXN for a type reference).
   *
   * @performance O(1) field read.
   */
  get uri(): URI.URI;

  /**
   * Returns true if the reference has a target available (inlined or resolver set).
   *
   * @performance O(1) field read.
   */
  get isAvailable(): boolean;

  /**
   * @returns The reference target.
   * May return `undefined` if the object is not loaded in the working set.
   * Accessing this property, even if it returns `undefined` will trigger the object to be loaded to the working set.
   * @deprecated A read with side effects (triggers loading, registers a resolution callback) that
   * can also throw. Use {@link peek} for a side-effect-free synchronous read, {@link load} to
   * resolve asynchronously, or the ref's atom for reactive access.
   *
   * @performance O(1) working-set lookup, but on a miss it schedules a load and registers a resolution callback.
   */
  get target(): T | undefined;

  /**
   * @returns The target when it is already materialized: the pinned target, or a side-effect-free
   * working-set lookup. Never throws and never triggers loading — the synchronous counterpart of
   * {@link tryLoad}. A just-added object can resolve here before it has settled into its own
   * document; callers that need a settled document must load instead.
   *
   * @performance O(1) working-set lookup; never loads and never throws.
   */
  peek(): T | undefined;

  /**
   * @returns Promise that will resolves with the target object.
   * Will load the object from disk if it is not present in the working set.
   * Short-circuits immediately when the target is already loaded.
   * @throws If the object is not available locally.
   *
   * @idiom org.dxos.echo.refLoad
   *   applies: Resolving a ref inside an async function or Effect handler — guarantees the object is available before proceeding
   *   instead-of: `ref.target` — not guaranteed to be defined in async contexts; use `await ref.load()` (or `yield* Database.load(ref)` in Effect) to ensure the target is present
   *   uses: {@link load}
   *   related: org.dxos.echo-react.useObjectReactive
   *
   * @performance Async; resolves immediately for an inlined or loaded target, otherwise loads from disk or the network.
   */
  load(options?: LoadOptions): Promise<T>;

  /**
   * @returns Promise that will resolves with the target object or undefined if the object is not loaded locally.
   *
   * @performance Async; resolves immediately for an inlined or loaded target, otherwise loads from disk or the network.
   */

  tryLoad(options?: LoadOptions): Promise<T | undefined>;

  /**
   * Subscribe to the ref's resolution event.
   * The callback fires when the target object becomes available in the working set
   * (e.g. when its document is loaded after sibling-client mutation).
   * Note: the resolver only schedules a notification when the target is requested
   * via {@link target} while it is not yet loaded.
   * @returns Function that unsubscribes the callback.
   *
   * @performance O(1) listener registration.
   */
  onResolved(callback: () => void): () => void;

  /**
   * Do not inline the target object in the reference.
   * Makes .target unavailable unless the reference is connected to a database context.
   *
   * When serialized with toJSON, the difference is between:
   * `{ "/": "dxn:..." }`
   * and
   * `{ "/": "dxn:...", "target": { ... } }`
   *
   * Clones the reference object.
   *
   * @performance O(1); allocates a new ref sharing the resolver.
   */
  noInline(): Ref<T>;

  /**
   * Read-only atom for the ref target.
   * Resolves once when the target loads; does NOT subscribe to target object mutations.
   * Use `Obj.atom(ref)` if you need reactive snapshots that update on every object mutation.
   *
   * @performance O(1) memoized atom-family lookup keyed by the ref URI.
   */
  get atom(): Atom.Atom<T | undefined>;

  /**
   * Serializes the reference to a JSON object.
   * The serialization format is compatible with the IPLD-style encoded references.
   * When a reference has a saved target (i.e. the target or object holding the reference is not in the database),
   * the target is included in the serialized object.
   *
   * Examples:
   * `{ "/": "dxn:..." }`
   * `{ "/": "dxn:...", "target": { ... } }`
   *
   * @performance O(1); allocates the encoded object, inlining the saved target by reference.
   */
  encode(): EncodedReference;

  /**
   * Makes the ref yieldable in `Effect.gen`: `const task = yield* ref` loads the target, failing with
   * `EntityNotFoundError` when it is absent (see {@link Database.load}). The database comes from
   * `Database.Service` and resolves a ref that is not bound to one (e.g. from `Ref.fromURI`).
   *
   * @performance Async; resolves immediately for an inlined or loaded target, otherwise loads from disk or the network.
   */
  [Symbol.iterator](): Effect.EffectIterator<Effect.Effect<T, EchoError.EntityNotFoundError, Database.Service>>;

  [RefTypeId]: {
    _T: T;
  };
}

export declare namespace Ref {
  /**
   * Target of the reference.
   */
  export type Target<R> = R extends Ref<infer U> ? U : never;
}

Ref.isRef = (obj: any): obj is Ref<any> => {
  return obj != null && typeof obj === 'object' && RefTypeId in obj;
};

Ref.hasEntityId = (id: EntityId) => (ref: Ref<any>) => {
  if (EFK.isEFK(ref.uri)) {
    return ref.peek()?.id === id;
  }
  const uri = EID.tryParse(ref.uri);
  return uri !== undefined && EID.isLocal(uri) && EID.getEntityId(uri) === id;
};

Ref.isRefSchema = (schema: Schema.Codec<any, any>): schema is RefSchema<any> => {
  return Ref.isRefSchemaAST(schema.ast);
};

Ref.isRefSchemaAST = (ast: SchemaAST.AST): boolean => {
  return SchemaAST.getAnnotation(ast, ReferenceAnnotationId) !== undefined;
};

Ref.make = <T extends AnyProperties>(obj: T): Ref<T> => {
  if (typeof obj !== 'object' || obj === null) {
    throw new TypeError('Expected: ECHO object.');
  }

  // TODO(dmaretskyi): Extract to `getObjectEchoUri` function.
  const id = obj.id;
  invariant(EntityId.isValid(id), 'Invalid object ID');
  const address: unknown = Reflect.get(obj, SelfURIId);
  const uri = EFK.isEFK(address) ? EFK.parse(address) : EID.make({ entityId: id });
  const ref = new RefImpl(uri, obj);
  return ref;
};

Ref.fromURI = (uri: URI.URI): Ref<any> => {
  assertArgument(typeof uri === 'string', 'uri', 'Expected URI string');
  return new RefImpl(uri);
};

/**
 * `reference` field on the schema object.
 */
export type JsonSchemaReferenceInfo = {
  /** One type (`$ref`), or several (`anyOf`) for a union reference. */
  schema: { $ref: string } | { anyOf: ReadonlyArray<{ $ref: string }> };
  schemaVersion?: string;
};

/**
 * Wire form of a reference: the `{ '/': uri }` shape stored in the Automerge document.
 *
 * A `Struct` rather than a `declare`: Effect 4 gives declarations no JSON-schema representation, so
 * a declared encoded side serializes to an opaque placeholder and the reference annotations on the
 * outer schema never reach the generated document.
 */
// The struct's field is a plain string while `EncodedReference` brands it as a `URI`; the values
// this encodes are URIs by construction, and the brand carries no runtime representation.
const EncodedReferenceSchema = Schema.Struct({ '/': Schema.String }) as unknown as Schema.Codec<EncodedReference> &
  Schema.Struct<{ readonly '/': Schema.String }>;

/** The `identifier` annotation every ref declaration carries, naming the type it points at. */
const refIdentifier = (target: string): string => `Ref<${target}>`;

/**
 * Whether a schema identifier names a ref declaration.
 *
 * A JSON-schema generator's default reference policy hoists anything carrying an identifier into
 * `$defs`, which would replace a ref property with a `$ref` and strip the annotations readers key
 * off; generators use this to keep refs inline while still naming genuinely recursive schemas.
 */
export const isRefIdentifier = (identifier: string | undefined): boolean => identifier?.startsWith('Ref<') ?? false;

/**
 * @internal
 */
// TODO(burdon): Move to json schema and make private?
export const createEchoReferenceSchema = (
  echoUri: string | undefined,
  typename: string | undefined,
  version: string | undefined,
): Schema.Codec<Ref<any>, EncodedReference> => {
  if (!echoUri && !typename) {
    throw new TypeError('Either echoUri or typename must be provided.');
  }

  const referenceInfo: JsonSchemaReferenceInfo = {
    schema: {
      // TODO(dmaretskyi): Include version?
      $ref: echoUri ?? DXN.make(typename!),
    },
    schemaVersion: version,
  };
  return makeReferenceSchema(refIdentifier(echoUri ?? DXN.make(typename!)), referenceInfo, {
    typename: typename ?? '',
    version,
  });
};

/**
 * A reference to an instance of any of `targets`.
 *
 * Its annotation names any object as the target, so a reader that knows one type per reference
 * (forms, queries) treats it as a reference to any object; `targets` names the members exactly.
 *
 * @internal
 */
export const createEchoUnionReferenceSchema = (
  targets: ReadonlyArray<RefereneAST>,
): Schema.Codec<Ref<any>, EncodedReference> => {
  assertArgument(targets.length > 0, 'targets', 'A union reference needs at least one target.');
  const refs = targets.map(({ typename, version }) => DXN.make(typename, version || undefined));
  return makeReferenceSchema(
    refIdentifier(refs.join(' | ')),
    { schema: { anyOf: refs.map(($ref) => ({ $ref })) } },
    { typename: ANY_OBJECT_TYPENAME, version: ANY_OBJECT_VERSION, targets },
  );
};

const makeReferenceSchema = (
  identifier: string,
  referenceInfo: JsonSchemaReferenceInfo,
  annotation: { typename: string; version: string | undefined; targets?: ReadonlyArray<RefereneAST> },
): Schema.Codec<Ref<any>, EncodedReference> => {
  // Effect 4 splits what v3's three-parameter `declare` did into two steps: `declare` states the
  // decoded type, `encodeTo` attaches the wire form and the transformation between them.
  const refSchema = Schema.declare<Ref<any>>(Ref.isRef)
    .annotate({
      // Without an `identifier` Effect renders every rejection of a ref field as the placeholder
      // `Expected <Declaration>`, which names neither the target type nor that a reference was
      // wanted; `InvalidOperationInput` interpolates that message verbatim to remote callers.
      // `identifier` only, since `title` and `description` travel into the generated JSON schema
      // and would overwrite whatever the field's own annotations say. Built from the same value as
      // `$ref` so it survives a JSON-schema round trip, which reconstructs the schema from `echoUri`
      // where the original had only a typename.
      identifier,
    })
    .pipe(
      Schema.encodeTo(
        // The JSON-schema keys live on the encoded node: `toJsonSchemaDocument` serializes the
        // encoded side of a transformed schema and does not see annotations on the type side.
        EncodedReferenceSchema.annotate({
          // TODO(dmaretskyi): We should remove `$id` and keep `$ref` with a fully qualified name.
          $id: JSON_SCHEMA_ECHO_REF_ID,
          $ref: JSON_SCHEMA_ECHO_REF_ID,
          reference: referenceInfo,
        }),
        SchemaTransformation.transformEffect({
          decode: (encoded) =>
            Effect.gen(function* () {
              const dbService = yield* Effect.serviceOption(Database.Service);
              // Widened because the runtime value is not always the declared encoded shape:
              // `Schema.is` routes an already-decoded `Ref` back through here.
              const candidate: unknown = encoded;

              if (Ref.isRef(candidate)) {
                return Option.isSome(dbService) ? dbService.value.db.makeRef(candidate.uri) : candidate;
              }
              if (!EncodedReference.isEncodedReference(candidate)) {
                return yield* Effect.fail(new SchemaIssue.InvalidValue(undefined, candidate));
              }

              const uri = EncodedReference.toURI(candidate);
              // Rejected here so a malformed URI from a caller (e.g. a full URI wrapped in `echo:///`)
              // never reaches the document, where it would resolve to nothing.
              if (EID.isEID(uri) && EID.tryParse(uri) === undefined) {
                return yield* Effect.fail(
                  new SchemaIssue.InvalidValue({ message: `Invalid echo URI: ${uri}` }, candidate),
                );
              }
              if (EFK.isEFK(uri) && EFK.tryParse(uri) === undefined) {
                return yield* Effect.fail(
                  new SchemaIssue.InvalidValue({ message: `Invalid echo-fk URI: ${uri}` }, candidate),
                );
              }
              return Option.isSome(dbService) ? dbService.value.db.makeRef(uri) : Ref.fromURI(uri);
            }),
          encode: (value) => {
            const candidate: unknown = value;
            if (Ref.isRef(candidate)) {
              return Effect.succeed(EncodedReference.fromURI(candidate.uri));
            }
            return EncodedReference.isEncodedReference(candidate)
              ? Effect.succeed(candidate)
              : Effect.fail(new SchemaIssue.InvalidValue(undefined, candidate));
          },
        }),
      ),
    )
    .annotate({
      [ReferenceAnnotationId]: annotation,
    });

  return refSchema;
};

/**
 * Load-source ceiling for a resolution request. Cheaper tiers are always probed first; the
 * ceiling caps how far a request is allowed to reach:
 * - `working-set`: synchronous, in-memory only. A miss settles `unavailable` immediately.
 * - `disk`: probe the working set, then local storage; never the network.
 * - `network`: probe the working set, disk, then fetch from peers.
 *
 * `unavailable` is always relative to the requested ceiling (disk-unavailable ≠ network-unavailable).
 */
export type RefSource = 'working-set' | 'disk' | 'network';

/**
 * A stateful, closure-aware handle to an in-flight (or settled) reference resolution.
 *
 * `ready` means the entity is FULLY USABLE: its own body and its strong-dependency closure are all
 * materialized. The body-vs-closure split is internal; `requesting` transparently covers "a
 * dependency is still loading".
 */
export interface RefResolverRequest {
  /**
   * `pending` is a one-way entry state (never re-entered). `requesting` means the body and/or
   * closure is still loading. `ready` means fully usable. `unavailable` means unreachable at the
   * requested ceiling.
   */
  readonly state: 'pending' | 'requesting' | 'ready' | 'unavailable';

  /**
   * Fires (deferred to a microtask) whenever {@link state} changes.
   */
  readonly stateChanged: Event<void>;

  /**
   * Synchronous snapshot of the resolved entity; defined iff `state === 'ready'`.
   */
  getResult(): AnyProperties | undefined;

  /**
   * Settles when `state ∈ {ready, unavailable}`.
   */
  wait(): Promise<AnyProperties | undefined>;

  /**
   * Decrements the refcount on the shared load op(s); cancels the underlying IO at zero.
   */
  abort(): void;
}

export interface RefResolver {
  /**
   * Resolve a reference, returning a stateful handle. `source` is a required ceiling; cheaper
   * tiers are always probed first.
   */
  resolve(uri: URI.URI, options: { source: RefSource }): RefResolverRequest;

  /**
   * Resolve ref synchronously from the objects in the working set.
   *
   * @param uri
   * @param load If true the resolver should attempt to load the object from disk.
   * @param onLoad Callback to call when the object is loaded.
   * @deprecated Use {@link resolve} with `{ source: 'working-set' }`. Removed in Task 11.
   */
  resolveSync(uri: URI.URI, load: boolean, onLoad?: () => void): AnyProperties | undefined;

  /**
   * Resolver ref asynchronously.
   * @deprecated Use {@link resolve} with `{ source: 'network' }`. Removed in Task 11.
   */
  resolveLegacy(uri: URI.URI, options?: LoadOptions): Promise<AnyProperties | undefined>;

  /**
   * @deprecated Use {@link resolve} + `Type.getSchema`. Removed in Task 11.
   */
  resolveSchema(uri: URI.URI): Promise<Schema.Codec<any, any> | undefined>;

  /**
   * Resolve the source `Type.AnyEntity` entity for a type URI. Used by
   * deserialization paths (`Obj.fromJSON`) to set the back-reference accessed
   * via `Obj.getType` / `Entity.getType`. Optional — resolvers that only
   * carry raw schemas may leave this unimplemented; the deserializer falls
   * back to leaving the type entity unset.
   * @deprecated Use {@link resolve}. Removed in Task 11.
   */
  resolveType?(uri: URI.URI): Promise<unknown | undefined>;
}

/**
 * A settled {@link RefResolverRequest} with a fixed `state` and `result`, used by resolvers
 * whose backends are fully synchronous (e.g. {@link StaticRefResolver}).
 */
export const makeSettledRequest = (
  state: RefResolverRequest['state'],
  result: AnyProperties | undefined,
): RefResolverRequest => ({
  state,
  stateChanged: new Event<void>(),
  getResult: () => (state === 'ready' ? result : undefined),
  wait: async () => (state === 'ready' ? result : undefined),
  abort: () => {},
});

export class RefImpl<T> implements Ref<T> {
  [RefTypeId] = refVariance;

  #uri: URI.URI;

  /**
   * Target is set when the reference is created from a specific object.
   * In this case, the target might not be in the database.
   */
  #target: T | undefined = undefined;

  #resolver?: RefResolver = undefined;
  #resolved = new Event<void>();

  /**
   * Callback to issue a reactive notification when object is resolved.
   */
  #resolverCallback = () => {
    this.#resolved.emit();
  };

  constructor(uri: URI.URI, target?: T) {
    this.#uri = uri;
    this.#target = target;
  }

  /**
   * @inheritdoc
   */
  get uri(): URI.URI {
    return this.#uri;
  }

  /**
   * @inheritdoc
   */
  get target(): T | undefined {
    if (this.#target) {
      return this.#target;
    }

    invariant(this.#resolver, 'Resolver is not set');
    return this.#resolver.resolveSync(this.#uri, true, this.#resolverCallback) as T | undefined;
  }

  /**
   * @inheritdoc
   */
  peek(): T | undefined {
    if (this.#target) {
      return this.#target;
    }
    if (!this.#resolver) {
      return undefined;
    }
    try {
      return this.#resolver.resolveSync(this.#uri, false, undefined) as T | undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * @inheritdoc
   */
  get isAvailable(): boolean {
    return this.#target !== undefined || this.#resolver !== undefined;
  }

  get atom(): Atom.Atom<T | undefined> {
    return RefAtoms.refFamily([this, false]);
  }

  /**
   * @inheritdoc
   */
  async load(options?: LoadOptions): Promise<T> {
    const obj = await this.tryLoad(options);
    if (obj == null) {
      throw new Error('Object not found');
    }
    return obj;
  }

  /**
   * @inheritdoc
   */
  async tryLoad(options?: LoadOptions): Promise<T | undefined> {
    if (this.#target) {
      // An inlined target never reaches the resolver, so it is checked here instead.
      const hidden = options?.deleted !== 'include' && isTargetDeleted(this.#target);
      return hidden ? undefined : this.#target;
    }
    invariant(this.#resolver, 'Resolver is not set');
    return (await this.#resolver.resolveLegacy(this.#uri, options)) as T | undefined;
  }

  /**
   * @inheritdoc
   */
  onResolved(callback: () => void): () => void {
    return this.#resolved.on(callback);
  }

  /**
   * Do not inline the target object in the reference.
   * Makes .target unavailable unless the reference is connected to a database context.
   * Clones the reference object.
   */
  noInline(): RefImpl<T> {
    const ref = new RefImpl<T>(this.#uri, undefined);
    ref.#resolver = this.#resolver;
    return ref;
  }

  encode(): EncodedReference {
    return {
      '/': this.#uri,
      ...(this.#target ? { target: this.#target } : {}),
    };
  }

  /**
   * Serializes the reference to a JSON object.
   * The serialization format is compatible with the IPLD-style encoded references.
   * When a reference has a saved target (i.e. the target or object holding the reference is not in the database),
   * the target is included in the serialized object.
   */
  toJSON(): EncodedReference {
    return this.encode();
  }

  toString(): string {
    if (this.#target) {
      return `Ref(${this.#target.toString()})`;
    }

    return `Ref(${this.#uri.toString()})`;
  }

  [inspectCustom]: CustomInspectFunction = (depth, options, inspect) => {
    return this.toString();
  };

  /**
   * Effect Hash trait. Required for MutableHashMap-based caches (e.g., Atom.family)
   * to deduplicate Ref instances that point to the same object.
   * ECHO proxies mint a new RefImpl whenever the object changes,
   * so without this, each one would create a separate cache entry.
   */
  [Hash.symbol](): number {
    return Hash.hash(this.#uri.toString());
  }

  /**
   * Effect Equal trait. See {@link Hash.symbol} for rationale. The resolver and target take part, so
   * refs to one object from different clients (same URI, different databases) are separate cache
   * entries rather than all resolving through whichever client's ref was cached first.
   */
  [Equal.symbol](that: Equal.Equal): boolean {
    return (
      that instanceof RefImpl &&
      this.#uri === that.uri &&
      this.#resolver === that.#resolver &&
      this.#target === that.#target
    );
  }

  pipe() {
    // eslint-disable-next-line prefer-rest-params
    return Pipeable.pipeArguments(this, arguments);
  }

  /**
   * @inheritdoc
   */
  [Symbol.iterator](): Effect.EffectIterator<Effect.Effect<T, EchoError.EntityNotFoundError, Database.Service>> {
    return makeRefLoad(this)[Symbol.iterator]();
  }

  /**
   * @internal
   */
  _setResolver(resolver: RefResolver): void {
    this.#resolver = resolver;
  }

  /**
   * @internal
   */
  _getSavedTarget(): T | undefined {
    return this.#target;
  }
}

/**
 * Loads the target, binding an unbound ref to the database in context; a bound ref keeps its own
 * resolver, which belongs to the client that minted it.
 */
const loadFromDatabase: <T>(ref: RefImpl<T>) => Effect.Effect<T, EchoError.EntityNotFoundError, Database.Service> =
  Effect.fnUntraced(function* (ref) {
    const { db } = yield* Database.Service;
    if (ref.isAvailable) {
      return yield* Database.load(ref);
    }
    const bound = new RefImpl(ref.uri);
    bound._setResolver(db.graph.createRefResolver({ context: { space: db.spaceId } }));
    return yield* Database.load(bound);
  });

/**
 * The effect a yielded ref runs. Deep equality (e.g. vitest's) walks iterables into it, so its only
 * enumerable field is the target URI: two refs compare by target, not by distinct load closures.
 */
interface RefLoad<T> extends Effect.Effect<T, EchoError.EntityNotFoundError, Database.Service> {
  readonly uri: URI.URI;
  readonly ref: RefImpl<T>;
}

const RefLoadProto = Effectable.Prototype<RefLoad<any>>({
  label: '@dxos/echo/Ref.load',
  evaluate() {
    return loadFromDatabase(this.ref);
  },
});

const makeRefLoad = <T>(ref: RefImpl<T>): RefLoad<T> =>
  Object.defineProperties(Object.create(RefLoadProto), {
    uri: { value: ref.uri, enumerable: true },
    ref: { value: ref, enumerable: false },
  });

/**
 * Internal API for setting the reference resolver.
 */
export const setRefResolver = (ref: Ref<any>, resolver: RefResolver) => {
  invariant(ref instanceof RefImpl, 'Ref is not an instance of RefImpl');
  ref._setResolver(resolver);
};

/**
 * Internal API for getting the saved target on a reference.
 */
export const getRefSavedTarget = (ref: Ref<any>): AnyProperties | undefined => {
  invariant(ref instanceof RefImpl, 'Ref is not an instance of RefImpl');
  return ref._getSavedTarget();
};

// Used to validate reference target type.
const refVariance: Ref<any>[typeof RefTypeId] = {
  _T: null as any,
};

export const refFromEncodedReference = (encodedReference: EncodedReference, resolver?: RefResolver): Ref<any> => {
  const uri = EncodedReference.toURI(encodedReference);
  const ref = new RefImpl(uri);

  // TODO(dmaretskyi): Handle inline target in the encoded reference.

  if (resolver) {
    setRefResolver(ref, resolver);
  }
  return ref;
};

export class StaticRefResolver implements RefResolver {
  public objects = new Map<EntityId, AnyProperties>();
  public schemas = new Map<URI.URI, Schema.Codec<any, any>>();

  /** Rows of mounted sources, whose address holds no entity id. */
  readonly #rows = new Map<URI.URI, AnyProperties>();

  addObject(obj: AnyProperties): this {
    this.objects.set(obj.id, obj);
    const address: unknown = Reflect.get(obj, SelfURIId);
    if (EFK.isEFK(address)) {
      this.#rows.set(address, obj);
    }
    return this;
  }

  addSchema(input: Type.AnyEntity): this {
    const schema = getStaticTypeSchema(input);
    invariant(schema, 'Type entity is missing its source schema');
    const uri = getSchemaURI(schema);
    invariant(uri, 'Schema has no URI');
    this.schemas.set(uri, schema);
    return this;
  }

  resolve(uri: URI.URI, _options: { source: RefSource }): RefResolverRequest {
    const obj = this.#lookup(uri);
    return makeSettledRequest(obj ? 'ready' : 'unavailable', obj);
  }

  resolveSync(uri: URI.URI, _load: boolean, _onLoad?: () => void): AnyProperties | undefined {
    return this.#lookup(uri);
  }

  async resolveLegacy(uri: URI.URI): Promise<AnyProperties | undefined> {
    return this.#lookup(uri);
  }

  async resolveSchema(uri: URI.URI): Promise<Schema.Codec<any, any> | undefined> {
    return this.schemas.get(uri);
  }

  #lookup(uri: URI.URI): AnyProperties | undefined {
    if (EFK.isEFK(uri)) {
      return this.#rows.get(uri);
    }
    const echoUri = EID.tryParse(uri);
    const id = echoUri ? EID.getEntityId(echoUri) : undefined;
    if (id == null) {
      return undefined;
    }
    return this.objects.get(id);
  }
}
