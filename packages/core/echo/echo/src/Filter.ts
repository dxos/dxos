//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Function from 'effect/Function';
import * as Match from 'effect/Match';
import * as Schema from 'effect/Schema';
import type * as Types from 'effect/Types';

import { type ForeignKey, type QueryAST } from '@dxos/echo-protocol';
import * as SchemaAST from '@dxos/effect/SchemaAST';
import { assertArgument } from '@dxos/invariant';
import { EFK, EID, EntityId, type URI } from '@dxos/keys';

import type * as Annotation from './Annotation.ts';
import type * as Change from './Change.ts';
import type * as Entity from './Entity.ts';
import type * as Feed from './Feed.ts';
import * as internal from './internal/index.ts';
import type * as Obj from './Obj.ts';
import * as Ref from './Ref.ts';
// eslint-disable-next-line @dxos/rules/import-as-namespace
import type * as Type$ from './Type.ts';

export const FilterTypeId = '~@dxos/echo/Filter' as const;
export type FilterTypeId = typeof FilterTypeId;

export interface Filter<T> {
  // TODO(dmaretskyi): See new effect-schema approach to variance.
  readonly [FilterTypeId]: { value: Types.Covariant<T> };

  ast: QueryAST.Filter;
}

export type Props<T> = {
  // Predicate or a value as a shorthand for `eq`.
  [K in keyof T & string]?: Filter<T[K]> | T[K];
};

export type Any = Filter<any>;

export type Type<F extends Any> = F extends Filter<infer T> ? T : never;

class FilterClass implements Any {
  private static 'variance': Any[FilterTypeId] = {} as Any[FilterTypeId];

  constructor(public readonly ast: QueryAST.Filter) {}

  [FilterTypeId] = FilterClass.variance;
}

/**
 * Type guard for filters.
 *
 * @performance O(1) brand check; no allocation.
 */
export const is = (value: unknown): value is Any => {
  return typeof value === 'object' && value !== null && FilterTypeId in value;
};

/**
 * Construct a filter from an ast.
 *
 * @performance O(1); wraps the AST without copying it.
 */
export const fromAst = (ast: QueryAST.Filter): Any => {
  return new FilterClass(ast);
};

/**
 * Filter that matches all objects.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
// TODO(dmaretskyi): `Entity.Any` would be more type-safe, but causes annoying errors in existing code
export const everything = (): FilterClass => {
  return new FilterClass({
    type: 'object',
    typename: null,
    props: {},
  });
};

/**
 * Filter that matches no objects.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const nothing = (): FilterClass => {
  return new FilterClass({
    type: 'not',
    filter: {
      type: 'object',
      typename: null,
      props: {},
    },
  });
};

/**
 * Filter by EntityId.
 *
 * @performance O(k) in the number of ids (validated); builds the AST without matching anything.
 */
export const id = (...ids: EntityId[]): Any => {
  assertArgument(
    ids.every((id) => EntityId.isValid(id)),
    'ids',
    'ids must be valid',
  );

  if (ids.length === 0) {
    return nothing();
  }

  return new FilterClass({
    type: 'object',
    typename: null,
    id: ids,
    props: {},
  });
};

/**
 * Filter by the id of an entity already in hand, keeping its type for the rest of the chain.
 *
 * @example
 * ```ts
 * db.query(Query.select(Filter.entity(task)).reference('watchers'));
 * ```
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const entity: {
  <T extends Entity.Unknown>(entity: T): Filter<T>;
  <T extends Obj.Unknown>(snapshot: Obj.Snapshot<T>): Filter<T>;
} = (entity: Entity.Unknown | Entity.Snapshot): Filter<any> => id(entity.id);

/**
 * Filter by mnemonic — the human-memorable short form of an object's id (see `Obj.getMnemonic`).
 * Input is case-insensitive.
 *
 * @example
 * ```ts
 * const [task] = await db.query(Filter.mnemonic('7qk2zb')).run();
 * ```
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const mnemonic = (mnemonic: string): Any => {
  const normalized = EntityId.normalizeMnemonic(mnemonic);
  assertArgument(
    EntityId.isValidMnemonic(normalized),
    'mnemonic',
    `mnemonic must be ${EntityId.mnemonicLength} base32 characters`,
  );

  return new FilterClass({
    type: 'mnemonic',
    mnemonic: normalized,
  });
};

/**
 * Filter by type.
 *
 * Accepts a `Type.Type` entity (the value produced by `Type.makeObject` /
 * `Type.makeRelation`), a `Schema.Union` of such entities (for filtering across a
 * union of ECHO types), or a fully-qualified type URI — an `echo:` EID (stored schema)
 * or a `dxn:` DXN (static schema). To filter by a bare typename, wrap it: `DXN.make(typename)`.
 *
 * @performance O(1) plus O(p) for props (O(k) for a union); builds the AST without matching anything.
 */
export const type: {
  <T extends Type$.AnyEntity>(type: T, props?: Props<Type$.InstanceType<T>>): Filter<Type$.InstanceType<T>>;
  // Schema-side overload restricted to the well-known unknown schemas and to
  // `Schema.Union(...)` of `Type.Type` entities (for filtering across a union
  // of ECHO types). Other raw schemas are rejected.
  <S extends internal.UnknownTypeSchema<any, any>>(
    schema: S,
    props?: Props<Schema.Schema.Type<S>>,
  ): Filter<Schema.Schema.Type<S>>;
  <S extends Schema.Union<readonly Schema.Codec<any, any>[]>>(
    union: S,
    props?: Props<Schema.Schema.Type<S>>,
  ): Filter<Schema.Schema.Type<S>>;
  (uri: URI.URI, props?: Props<unknown>): Filter<any>;
  // Passthrough overload for callers that hold a `Type.AnyEntity | URI.URI` union
  // (e.g. Query.type / Query.sourceOf / Query.targetOf impls). Listed last so the
  // typed overloads above still win for monomorphic inputs.
  (input: Type$.AnyEntity | URI.URI, props?: Props<unknown>): Filter<unknown>;
} = (input: Type$.AnyEntity | Schema.Codec<any, any> | URI.URI, props?: Props<unknown>): any => {
  if (Schema.isSchema(input) && SchemaAST.isUnion(input.ast)) {
    const typenames = input.ast.types.map((t) => internal.getTypeURIFromSpecifier(Schema.make(t)));
    return new FilterClass({
      type: 'or',
      filters: typenames.map((typename) => ({
        type: 'object',
        typename,
        props: {},
      })),
    });
  }

  const uri = internal.getTypeURIFromSpecifier(input);
  return new FilterClass({
    type: 'object',
    typename: uri,
    ...propsFilterToAst(props ?? {}),
  });
};

/**
 * Filter by tag.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const tag = (tag: string): Any => {
  return new FilterClass({
    type: 'tag',
    tag,
  });
};

/**
 * Filter by an annotation set on the entity with `Annotation.set`. Keyed annotations are not queryable.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const annotation: {
  /** Matches entities that carry the annotation, whatever its value. */
  <T>(annotation: Annotation.Annotation<T>): Any;
  /** Matches entities whose value equals `value`; only scalar values can be compared. */
  <T extends string | number | boolean>(annotation: Annotation.Annotation<T>, value: T): Any;
} = (annotation: Annotation.Annotation<unknown>, value?: string | number | boolean): Any => {
  assertArgument(!annotation.keyed, 'annotation', `Keyed annotation ${annotation.key} is not queryable.`);
  return new FilterClass({
    type: 'annotation',
    key: annotation.key,
    ...(value !== undefined ? { value } : {}),
  });
};

/**
 * Options for {@link key} filter.
 */
export type KeyFilterOptions = {
  /**
   * Optional semver range expression (e.g. `^1.2.3`, `~2.0.0`, `>=1.0.0 <2.0.0`).
   * Matches the object's meta `version` field against the range.
   * If omitted, matches any version (including objects with no version).
   */
  version?: string;
};

/**
 * Filter by registry key stored in object meta.
 *
 * @example
 * ```ts
 * Filter.key('com.example.type.foo');
 * Filter.key('com.example.type.foo', { version: '^1.2.3' });
 * ```
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const key = (key: string, options?: KeyFilterOptions): Any => {
  return new FilterClass({
    type: 'object',
    typename: null,
    props: {},
    metaKey: key,
    metaVersion: options?.version,
  });
};

/**
 * Filter by properties.
 *
 * @performance O(p) in the number of predicates; builds the AST without matching anything.
 */
export const props = <T>(props: Props<T>): Filter<T> => {
  return new FilterClass({
    type: 'object',
    typename: null,
    ...propsFilterToAst(props),
  });
};

export type TextSearchOptions = {
  // TODO(dmaretskyi): Hybrid search.
  type?: 'full-text' | 'vector';
};

/**
 * Full-text or vector search.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const text = (
  // TODO(dmaretskyi): Consider passing a vector here, but really the embedding should be done on the query-executor side.
  text: string,
  options?: TextSearchOptions,
): Any => {
  return new FilterClass({
    type: 'text-search',
    text,
    searchKind: options?.type,
  });
};

/**
 * Filter by foreign keys.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const foreignKeys = <S extends Type$.AnyEntity | URI.URI>(
  schema: S,
  keys: ForeignKey[],
): Filter<S extends Type$.AnyEntity ? Type$.InstanceType<S> : unknown> => {
  const uri = internal.getTypeURIFromSpecifier(schema);
  return new FilterClass({
    type: 'object',
    typename: uri,
    props: {},
    foreignKeys: keys,
  });
};

/**
 * Predicate for property to be equal to the provided value.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const eq = <T>(value: T): Filter<T | undefined> => {
  if (!Ref.isRef(value) && typeof value === 'object' && value !== null) {
    throw new TypeError('Cannot use object as a value for eq filter');
  }

  return new FilterClass({
    type: 'compare',
    operator: 'eq',
    value: Ref.isRef(value) ? value.noInline().encode() : value,
  });
};

/**
 * Predicate for property to be not equal to the provided value.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const neq = <T>(value: T): Filter<T | undefined> => {
  return new FilterClass({
    type: 'compare',
    operator: 'neq',
    value,
  });
};

/**
 * Predicate for property to be greater than the provided value.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const gt = <T>(value: T): Filter<T | undefined> => {
  return new FilterClass({
    type: 'compare',
    operator: 'gt',
    value,
  });
};

/**
 * Predicate for property to be greater than or equal to the provided value.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const gte = <T>(value: T): Filter<T | undefined> => {
  return new FilterClass({
    type: 'compare',
    operator: 'gte',
    value,
  });
};

/**
 * Predicate for property to be less than the provided value.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const lt = <T>(value: T): Filter<T | undefined> => {
  return new FilterClass({
    type: 'compare',
    operator: 'lt',
    value,
  });
};

/**
 * Predicate for property to be less than or equal to the provided value.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const lte = <T>(value: T): Filter<T | undefined> => {
  return new FilterClass({
    type: 'compare',
    operator: 'lte',
    value,
  });
};

/**
 * Predicate for property to be in the provided array, or in the set of values projected
 * from a subquery's results (an uncorrelated `col IN (SELECT property FROM ...)` semi-join —
 * see `Query.project`). The subquery may target a different scope than the parent query; it
 * is resolved once at execution time.
 * @param values - Values to check against, or a single subquery projection.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
const in$: {
  <T>(projection: internal.Projection<T>): Filter<T>;
  <T>(...values: T[]): Filter<T>;
} = <T>(...args: [internal.Projection<T>] | T[]): Filter<T> => {
  if (args.length === 1 && internal.isProjection(args[0])) {
    const projection = args[0];
    return new FilterClass({
      type: 'in-query',
      subquery: projection.query,
      property: projection.property,
    });
  }
  return new FilterClass({
    type: 'in',
    values: args,
  });
};
export { in$ as in };

/**
 * Predicate for an array property to contain the provided value.
 * @param value - Value to check against.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const contains = <T>(value: T): Filter<readonly T[] | undefined> => {
  return new FilterClass({
    type: 'contains',
    value,
  });
};

/**
 * Predicate for property to be in the provided range.
 * @param from - Start of the range (inclusive).
 * @param to - End of the range (exclusive).
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const between = <T>(from: T, to: T): Filter<T> => {
  return new FilterClass({
    type: 'range',
    from,
    to,
  });
};

type TimeRange = { after?: Date | number; before?: Date | number };

const _toUnixMs = (date: Date | number): number => (typeof date === 'number' ? date : date.getTime());

const _timeRangeFilter = (field: 'updatedAt' | 'createdAt', range: TimeRange): Any => {
  const filters: Any[] = [];
  if (range.after != null) {
    filters.push(new FilterClass({ type: 'timestamp', field, operator: 'gte', value: _toUnixMs(range.after) }));
  }
  if (range.before != null) {
    filters.push(new FilterClass({ type: 'timestamp', field, operator: 'lte', value: _toUnixMs(range.before) }));
  }
  if (filters.length === 0) {
    return everything();
  }
  return filters.length === 1 ? filters[0] : and(...filters);
};

/**
 * Filter objects by updatedAt timestamp.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const updated = (range: TimeRange): Any => _timeRangeFilter('updatedAt', range);

/**
 * Filter objects by createdAt timestamp.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const created = (range: TimeRange): Any => _timeRangeFilter('createdAt', range);

/**
 * Range of feed cursors, as read off items with `Feed.getCursor`.
 * Both bounds name an item and exclude it: `begin` is the last item already consumed, `end` the
 * first item not wanted.
 */
export type FeedCursorRange = {
  /** Read after this cursor. Defaults to the start of the feed ({@link Feed.START}). */
  begin?: Feed.Cursor | Feed.LocalCursor;
  /** Read up to but not including this cursor. Defaults to the end of the feed. */
  end?: Feed.Cursor;
  /**
   * The order the cursors are positions in: `edge`, the position the authority assigned
   * ({@link Feed.getCursor}), or `local`, a walk's local cursor ({@link Feed.getLocalCursor}).
   * Defaults to `local` in a walk scope and `edge` elsewhere. In a walk of every branch, `edge` gives only the items
   * with a position, in position order.
   */
  positions?: 'local' | 'edge';
};

/**
 * Filter feed items to a cursor range — see `Feed.getCursor` for reading a cursor off an item, and
 * `Feed.START` for the sentinel that bounds nothing.
 *
 * The range is pushed into the index scan, so a reader that keeps a cursor pays for what is new
 * rather than for the whole feed. Combine with `limit()` for a bounded page. Results come back in
 * append order and cover positioned items only — an item a peer wrote but the position authority
 * has not yet acknowledged has no place in that order, and `Feed.START` selects the same set from
 * the beginning rather than everything. Only meaningful against a feed scope — an automerge object
 * carries no position, so a query that also selects a space's documents is rejected.
 *
 * @example
 * ```ts
 * // The next 10 items after the last one this reader consumed.
 * db.query(Query.select(Filter.feedCursor({ begin: cursor })).limit(10).from(feed));
 *
 * // Everything between two known items, excluding both.
 * db.query(Query.select(Filter.feedCursor({ begin: first, end: last })).from(feed));
 * ```
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const feedCursor = (range: FeedCursorRange = {}): Any =>
  new FilterClass({
    type: 'feed-cursor',
    ...(range.begin !== undefined ? { begin: range.begin } : {}),
    ...(range.end !== undefined ? { end: range.end } : {}),
    ...(range.positions !== undefined ? { positions: range.positions } : {}),
  });

export type ChildOfOptions = {
  /** Whether to match transitively (grandchildren, etc.). Defaults to true. */
  transitive?: boolean;
};

/**
 * Filter objects that are children of the specified parent(s).
 * Accepts ECHO objects, Refs, or arrays of either.
 * Refs are resolved to DXNs without loading; objects use {@link Obj.getURI}.
 * A ref to a row of a mounted source matches nothing until its target is loaded.
 * With transitive=true (default), also matches grandchildren and beyond.
 *
 * @performance O(k) in the number of parents; refs are read by URI without loading.
 */
export const childOf = (
  parents: Obj.Unknown | Ref.Unknown | readonly (Obj.Unknown | Ref.Unknown)[],
  options?: ChildOfOptions,
): Any => {
  const items = Array.isArray(parents) ? parents : [parents];
  return new FilterClass({
    type: 'child-of',
    parents: items.flatMap(getAnchorIds),
    transitive: options?.transitive ?? true,
  });
};

/** An `echo-fk` address holds no entity id, so its row is named by its own, which only a loaded target gives. */
const getAnchorIds = (item: Obj.Unknown | Ref.Unknown): EID.EID[] => {
  const uri = Ref.isRef(item) ? item.uri : internal.getUri(item);
  if (!EFK.isEFK(uri)) {
    return [EID.parse(uri)];
  }
  const target = Ref.isRef(item) ? item.peek() : item;
  return target ? [EID.make({ entityId: target.id })] : [];
};

/**
 * Select Automerge changes instead of objects: one {@link Change.Change} per change to the documents
 * holding `targets`, or to every document in the space when called with no argument.
 *
 * Changes belong to documents, not entities. Entities that share a document share its changes, and
 * content held by another entity (a document's `Text`) needs its own target. Only the host answers
 * these queries; a space-wide query must aggregate, and the index answers it only at hour
 * granularity (see `Aggregate.time`).
 *
 * @example
 * ```ts
 * Query.select(Filter.changes()).aggregate({ day: Aggregate.time('time', 'day'), changes: Aggregate.count() });
 * Query.select(Filter.changes([doc, doc.content])).orderBy(Order.property('time', 'desc')).limit(50);
 * ```
 *
 * @performance O(k) in the number of targets; refs are read by URI without loading.
 */
export const changes = (
  targets?: Obj.Unknown | Ref.Unknown | readonly (Obj.Unknown | Ref.Unknown)[],
): Filter<Change.Change> => {
  if (targets === undefined) {
    return new FilterClass({ type: 'changes' });
  }
  const items = Array.isArray(targets) ? targets : [targets];
  return new FilterClass({
    type: 'changes',
    targets: items.flatMap(getAnchorIds),
  });
};

/**
 * Filter objects by whether they have a parent, regardless of which object it is.
 * `Filter.hasParent(false)` selects root objects — those never passed to `Obj.setParent`.
 * Unlike {@link childOf} this reads the object's own parent slot, so it costs no traversal.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const hasParent = (value = true): Any =>
  new FilterClass({
    type: 'has-parent',
    value,
  });

/**
 * Negate the filter.
 *
 * @performance O(1); builds a filter AST node without matching anything.
 */
export const not = <F extends Any>(filter: F): Filter<Type<F>> => {
  return new FilterClass({
    type: 'not',
    filter: filter.ast,
  });
};

/**
 * Combine filters with a logical AND.
 *
 * @performance O(k) in the number of filters; builds the AST without matching anything.
 */
export const and = <Filters extends readonly Any[]>(...filters: Filters): Filter<Type<Filters[number]>> => {
  return new FilterClass({
    type: 'and',
    filters: filters.map((f) => f.ast),
  });
};

/**
 * Combine filters with a logical OR.
 *
 * @performance O(k) in the number of filters; builds the AST without matching anything.
 */
export const or = <Filters extends readonly Any[]>(...filters: Filters): Filter<Type<Filters[number]>> => {
  return new FilterClass({
    type: 'or',
    filters: filters.map((f) => f.ast),
  });
};

// TODO(dmaretskyi): Add `Filter.match` to support pattern matching on string props.

const propsFilterToAst = (predicates: Props<any>): Pick<QueryAST.FilterObject, 'id' | 'props'> => {
  let idFilter: readonly EntityId[] | undefined;
  if ('id' in predicates) {
    assertArgument(
      typeof predicates.id === 'string' || Array.isArray(predicates.id),
      'predicates.id',
      'invalid id filter',
    );
    idFilter = typeof predicates.id === 'string' ? [predicates.id] : predicates.id;
    Schema.decodeSync(Schema.toType(Schema.Array(EntityId)))(idFilter);
  }

  return {
    id: idFilter,
    props: Object.fromEntries(
      Object.entries(predicates)
        .filter(([prop, _value]) => prop !== 'id')
        .map(([prop, predicate]) => [prop, processPredicate(predicate)]),
    ) as Record<string, QueryAST.Filter>,
  };
};

const processPredicate = (predicate: any): QueryAST.Filter => {
  return Match.value(predicate).pipe(
    Match.withReturnType<QueryAST.Filter>(),
    Match.when(is, (predicate) => predicate.ast),
    // TODO(wittjosiah): Add support for array predicates.
    Match.when(Array.isArray, (_predicate) => {
      throw new Error('Array predicates are not yet supported.');
    }),
    Match.when(
      (predicate: any) => !Ref.isRef(predicate) && typeof predicate === 'object' && predicate !== null,
      (predicate) => {
        const nestedProps = Object.fromEntries(
          Object.entries(predicate).map(([key, value]) => [key, processPredicate(value)]),
        );

        return {
          type: 'object',
          typename: null,
          props: nestedProps,
        };
      },
    ),
    Match.orElse((value) => eq(value).ast),
  );
};

/**
 * Returns a human-readable string representation of a Filter AST.
 *
 * @performance O(AST size) string build; meant for logs and tooling, not hot paths.
 */
export const pretty = (filter: Any): string => internal.prettyFilter(filter.ast);

/**
 * Create a predicate from a filter.
 *
 * @performance O(filter size) per entity in memory; a text-search clause serializes the whole entity on every match.
 */
export const toPredicate: {
  <T extends Entity.Unknown>(filter: Filter<T>): (entity: Entity.Unknown) => entity is T;
  <T extends Entity.Unknown>(entity: Entity.Unknown, filter: Filter<T>): entity is T;
} = Function.dual<
  <T extends Entity.Unknown>(filter: Filter<T>) => (entity: Entity.Unknown) => entity is T,
  <T extends Entity.Unknown>(entity: Entity.Unknown, filter: Filter<T>) => entity is T
>(2, <T extends Entity.Unknown>(entity: Entity.Unknown, filter: Filter<T>): entity is T =>
  internal.filterMatchEntity(filter.ast, entity),
);
