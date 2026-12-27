//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';

import { type QueryAST, isEncodedReference } from '@dxos/echo-protocol';
import { EID } from '@dxos/keys';

import * as Mount from '../Mount.ts';
import { filterMappings, isRowOf, matchesType } from '../routing.ts';
import type * as RowId from '../RowId.ts';
import * as SourceAdapter from '../SourceAdapter.ts';
import { selectOf } from './record.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

/** An ECHO query as the list request that answers it, and what the adapter must do beside sending it. */
export type Compiled = {
  mapping: Mount.TypeMapping;
  /** `page` is `first`; the adapter sets it. */
  plan: ServiceProfile.HttpPlan;
  /** Sort paths, then the id columns; `text` marks a sort on a string field. */
  order: readonly { path: string; direction: 'asc' | 'desc'; integer: boolean; text: boolean }[];
  /** The most rows to return, which may be 0. */
  limit: number;
  skip: number;
  /** Matching rows may be missing: the answer is cut, or the service leaves out some rows that match. */
  truncated: boolean;
  /**
   * Rows are read by key: the keys, as {@link spellKey} spells them.
   * An empty array means that no request is sent and no row returned: with `truncated` the answer is cut, as a
   * predicate cannot be sent or `skip` passes the profile's `maxOffset`; without it no row can match.
   * A row must also pass `plan.filters` when there are any.
   */
  keys?: readonly string[];
  /** A single ref whose reverse lookup must drop rows whose first key, as {@link spellKey} spells it, is not in `keys`. */
  firstKeyOf?: { path: string; keys: ReadonlySet<string> };
};

/** What a filter asks of the service; every part must hold, and with no part at all every row matches. */
type Predicate = {
  readonly filters: readonly ServiceProfile.HttpFilter[];
  /** The keys a row must be among; empty when no row can match. */
  readonly keys?: ReadonlySet<string>;
  readonly firstKeyOf?: Compiled['firstKeyOf'];
  /** The parts leave out some rows that match. */
  readonly truncated: boolean;
  /** The service cannot take the filter, so no row may be returned for it. */
  readonly unsent?: boolean;
};

/** A query over one collection, before it becomes a plan. */
type Selection = {
  readonly mapping: Mount.TypeMapping;
  readonly where: Predicate;
  readonly order: readonly OrderTerm[];
  readonly skip: number;
  readonly limit?: number;
};

type OrderTerm = Compiled['order'][number] & { readonly param: string };

type Context = Pick<SourceAdapter.SourceQuery, 'mount' | 'mounts' | 'resolveId'>;

type RefMapping = Extract<Mount.FieldMapping, { kind: 'ref' }>;

type ValueMapping = Extract<Mount.FieldMapping, { kind: 'column' | 'enum' }>;

const ALL: Predicate = { filters: [], truncated: false };
const NONE: Predicate = { filters: [], keys: new Set(), truncated: false };

/** Stands for a filter that cannot be sent; unlike `NONE`, its negation is not known to match every row. */
const UNSENT: Predicate = { filters: [], truncated: true, unsent: true };

/** Translates an ECHO query over one mapped type into one list request of a web API. */
export const compile = (
  request: SourceAdapter.SourceQuery,
  profile: ServiceProfile.ServiceProfile,
): Result.Result<Compiled, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const selection = yield* compileSelection(request.query, request);
    const { mapping, order, skip } = selection;
    const constraint = yield* compileConstraint(request.constrain, mapping, request);
    const where = and([selection.where, constraint]);
    // Rows that fail a predicate must not pass for an answer, so it is cut instead.
    const cut = where.unsent || skip > profile.maxOffset;
    const { filters, keys, firstKeyOf, truncated } = cut ? { ...NONE, truncated: true } : where;
    const limit = Math.max(0, Math.trunc(Math.min(request.limit, selection.limit ?? request.limit)));

    return {
      mapping,
      plan: {
        collection: mapping.table,
        select: selectOf(mapping),
        filters,
        order: order.map(({ param, direction }) => ({ param, direction })),
        page: { kind: 'first' },
        pageSize: Math.min(limit, profile.maxPageSize),
      },
      order: [
        ...order.map(({ path, direction, integer, text }) => ({ path, direction, integer, text })),
        // The service breaks ties itself, so the id has no sort key in the plan.
        ...mapping.id.columns.map((path) => ({
          path,
          direction: 'asc' as const,
          integer: mapping.id.kind === 'integer',
          text: false,
        })),
      ],
      limit,
      skip,
      truncated,
      ...(keys && { keys: [...keys] }),
      ...(firstKeyOf && { firstKeyOf }),
    };
  });

/** A key as the service writes it in a filter or an address: the last segment of the id it was stripped from. */
export const spellKey = (mapping: Mount.TypeMapping, key: string | bigint): string => {
  const { strip } = mapping.id;
  if (strip === undefined) {
    return String(key);
  }
  const id = `${strip}${key}`;
  return id.slice(id.lastIndexOf('/') + 1);
};

const compileSelection = (
  query: QueryAST.Query,
  context: Context,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    switch (query.type) {
      case 'select': {
        const mapping = yield* findMapping(query.filter, context);
        return { mapping, where: compileFilter(query.filter, mapping, context), order: [], skip: 0 };
      }
      case 'filter': {
        // One filter, so that a type named by either part gives the collection for both.
        if (query.selection.type === 'select' || query.selection.type === 'filter') {
          const filters = [query.selection.filter, query.filter];
          return yield* compileSelection({ ...query.selection, filter: { type: 'and', filters } }, context);
        }
        const selection = yield* compileSelection(query.selection, context);
        yield* checkUnpaged(selection, query.type);
        const where = and([selection.where, compileFilter(query.filter, selection.mapping, context)]);
        return { ...selection, where };
      }
      case 'order': {
        const selection = yield* compileSelection(query.query, context);
        yield* checkUnpaged(selection, query.type);
        const terms: OrderTerm[] = [];
        for (const order of query.order) {
          terms.push(yield* compileOrder(order, selection.mapping));
        }
        // The outer order dominates, and the inner one breaks its ties.
        return { ...selection, order: [...terms, ...selection.order] };
      }
      case 'limit': {
        const selection = yield* compileSelection(query.query, context);
        return { ...selection, limit: Math.min(selection.limit ?? query.limit, query.limit) };
      }
      case 'skip': {
        const selection = yield* compileSelection(query.query, context);
        const skip = Math.max(0, Math.trunc(query.skip));
        return {
          ...selection,
          skip: selection.skip + skip,
          // A skip outside a limit drops rows of that window rather than moving it.
          limit: selection.limit === undefined ? undefined : selection.limit - skip,
        };
      }
      case 'options': {
        const selection = yield* compileSelection(query.query, context);
        // A foreign row is never a deleted object.
        return query.options.deleted === 'only' ? { ...selection, where: NONE } : selection;
      }
      case 'from':
        if (query.from._tag === 'query') {
          return yield* unsupported('Query clause is not supported: from with a query');
        }
        return yield* compileSelection(query.query, context);
      default:
        return yield* unsupported(`Query clause is not supported: ${query.type}`);
    }
  });

const unsupported = (message: string): Result.Result<never, SourceAdapter.UnsupportedQueryError> =>
  Result.fail(new SourceAdapter.UnsupportedQueryError({ message }));

/** One request applies its window last, so a clause outside the window would act on the wrong rows. */
const checkUnpaged = (selection: Selection, clause: string): Result.Result<void, SourceAdapter.UnsupportedQueryError> =>
  selection.limit !== undefined || selection.skip > 0
    ? unsupported(`Query clause is not supported after limit or skip: ${clause}`)
    : Result.succeed(undefined);

const findMapping = (
  filter: QueryAST.Filter,
  context: Context,
): Result.Result<Mount.TypeMapping, SourceAdapter.UnsupportedQueryError> => {
  const [mapping, ...others] = filterMappings(filter, context) ?? [];
  if (!mapping) {
    return unsupported(`Query names no type of mount: ${context.mount.name}`);
  }
  if (others.length > 0) {
    const typenames = [mapping, ...others].map((candidate) => candidate.typename);
    return unsupported(`Query names several mapped types: ${typenames.join(', ')}`);
  }
  return Result.succeed(mapping);
};

const compileOrder = (
  order: QueryAST.Order,
  mapping: Mount.TypeMapping,
): Result.Result<OrderTerm, SourceAdapter.UnsupportedQueryError> => {
  if (order.kind !== 'property') {
    return unsupported(`Query order is not supported: ${order.kind}`);
  }
  const { property, direction } = order;
  const field = findField(mapping, property);
  if (!field || field.kind === 'const' || field.sort === undefined) {
    return unsupported(`Query order names a field with no sort parameter: ${property}`);
  }
  return Result.succeed({
    param: field.sort,
    path: field.kind === 'column' || field.kind === 'enum' ? field.column : field.columns[0],
    direction,
    integer: false,
    text:
      field.kind === 'concat' || (field.kind === 'column' && (field.codec === undefined || field.codec === 'string')),
  });
};

const compileConstraint = (
  constrain: SourceAdapter.SourceQuery['constrain'],
  mapping: Mount.TypeMapping,
  context: Context,
): Result.Result<Predicate, SourceAdapter.UnsupportedQueryError> => {
  if (!constrain) {
    return Result.succeed(ALL);
  }
  const { field: property, keys } = constrain;
  if (property === undefined) {
    return Result.succeed(compileKeys(keys, mapping));
  }
  const field = findField(mapping, property);
  if (field && field.kind !== 'ref') {
    return unsupported(`Query property is not a mapped ref: ${property}`);
  }
  if (field?.filter === undefined) {
    return Result.succeed(UNSENT);
  }
  const target = refTarget(field, context);
  // `Row` shows no ref to a row that no mount maps, or that several columns key.
  const targets = target?.mapping.id.columns.length === 1 ? keys.map(([key]) => spellKey(target.mapping, key)) : [];
  return Result.succeed(compileRef(field, field.filter, 'in', targets));
};

const compileFilter = (filter: QueryAST.Filter, mapping: Mount.TypeMapping, context: Context): Predicate => {
  switch (filter.type) {
    case 'object': {
      if (filter.typename !== null && !matchesType(mapping, filter.typename)) {
        return NONE;
      }
      const predicates = Object.entries(filter.props).map(([property, propertyFilter]) => {
        const field = findField(mapping, property);
        return field ? compileProperty(propertyFilter, field, context) : UNSENT;
      });
      if (filter.id && filter.id.length > 0) {
        predicates.push(compileIds(filter.id, mapping, context));
      }
      if ((filter.foreignKeys && filter.foreignKeys.length > 0) || filter.metaKey !== undefined) {
        predicates.push(UNSENT);
      }
      return and(predicates);
    }
    case 'text-search':
      return compileTextSearch(filter, mapping.fields);
    case 'and':
      return and(filter.filters.map((inner) => compileFilter(inner, mapping, context)));
    case 'or':
      return or(filter.filters.map((inner) => compileFilter(inner, mapping, context)));
    case 'not':
      return not(compileFilter(filter.filter, mapping, context));
    default:
      return UNSENT;
  }
};

const compileProperty = (filter: QueryAST.Filter, field: Mount.FieldMapping, context: Context): Predicate => {
  switch (filter.type) {
    case 'compare': {
      // The service has no predicate for an absent field.
      if (filter.value === undefined) {
        return UNSENT;
      }
      return filter.operator === 'neq'
        ? not(compileValues(field, 'eq', [filter.value], context))
        : compileValues(field, filter.operator, [filter.value], context);
    }
    case 'in':
      return compileValues(field, 'in', filter.values, context);
    case 'range':
      return and([
        compileValues(field, 'gte', [filter.from], context),
        compileValues(field, 'lte', [filter.to], context),
      ]);
    case 'text-search':
      return compileTextSearch(filter, [field]);
    case 'and':
      return and(filter.filters.map((inner) => compileProperty(inner, field, context)));
    case 'or':
      return or(filter.filters.map((inner) => compileProperty(inner, field, context)));
    case 'not':
      return not(compileProperty(filter.filter, field, context));
    default:
      return UNSENT;
  }
};

/** Compares a field with ECHO values; a value the field can never show matches no row. */
const compileValues = (
  field: Mount.FieldMapping,
  op: Exclude<ServiceProfile.HttpFilter['op'], 'neq' | 'search'>,
  values: readonly unknown[],
  context: Context,
): Predicate => {
  if (field.kind === 'const' || field.kind === 'concat' || field.filter === undefined) {
    return UNSENT;
  }
  if (field.kind === 'ref') {
    return op === 'eq' || op === 'in'
      ? compileRef(
          field,
          field.filter,
          op,
          values.map((value) => toRefKey(field, value, context)).filter((key) => key !== undefined),
        )
      : UNSENT;
  }
  if (field.kind === 'column' && (field.codec === 'json' || field.codec === 'bytes')) {
    return UNSENT;
  }
  const stored = new Set(values.map((value) => toServiceValue(field, value)).filter((value) => value !== undefined));
  return stored.size === 0 ? NONE : { ...ALL, filters: [{ param: field.filter, op, values: [...stored] }] };
};

const compileRef = (field: RefMapping, param: string, op: 'eq' | 'in', targets: readonly string[]): Predicate => {
  const keys = new Set(targets);
  return keys.size === 0
    ? NONE
    : {
        ...ALL,
        filters: [{ param, op, values: [...keys] }],
        // The service matches any key of a list, and the field shows only the first.
        ...(!field.many && { firstKeyOf: { path: field.columns[0], keys } }),
      };
};

/** Matches the rows of this mapping among `ids`; the ids of other collections match nothing here. */
const compileIds = (ids: readonly string[], mapping: Mount.TypeMapping, context: Context): Predicate =>
  compileKeys(
    ids
      .map(context.resolveId)
      .filter((row) => row !== undefined)
      .filter((row) => isRowOf(row, context.mount, mapping))
      .map(({ key }) => key),
    mapping,
  );

const compileKeys = (keys: readonly RowId.RowKey[], mapping: Mount.TypeMapping): Predicate =>
  mapping.id.columns.length === 1
    ? { ...ALL, keys: new Set(keys.map(([key]) => spellKey(mapping, key))) }
    : // A service addresses a record by one value.
      UNSENT;

const compileTextSearch = (
  { text, searchKind }: QueryAST.FilterTextSearch,
  fields: readonly Mount.FieldMapping[],
): Predicate => {
  // A blank text would match every row.
  if (text.trim() === '') {
    return NONE;
  }
  const [param] = fields
    .map((field) => (field.kind === 'const' ? undefined : field.search))
    .filter((search) => search !== undefined);
  return param === undefined || searchKind === 'vector'
    ? UNSENT
    : { ...ALL, filters: [{ param, op: 'search', values: [text] }] };
};

const isNone = ({ keys }: Predicate): boolean => keys?.size === 0;

const isAll = ({ filters, keys, truncated }: Predicate): boolean => filters.length === 0 && !keys && !truncated;

/** The one `eq` or `in` filter a predicate consists of, whose values can be merged or excluded. */
const membershipOf = ({ filters, keys, truncated }: Predicate): ServiceProfile.HttpFilter | undefined => {
  const [filter, ...others] = filters;
  return filter && others.length === 0 && !keys && !truncated && (filter.op === 'eq' || filter.op === 'in')
    ? filter
    : undefined;
};

const and = (predicates: readonly Predicate[]): Predicate =>
  predicates.reduce((left, right) => {
    if (isNone(left) || isNone(right)) {
      return isNone(left) ? left : right;
    }
    // Only one ref's first key can be checked.
    const samePath = left.firstKeyOf?.path === right.firstKeyOf?.path;
    if (left.unsent || right.unsent || (left.firstKeyOf && right.firstKeyOf && !samePath)) {
      return UNSENT;
    }
    const keys = left.keys && right.keys ? intersect(left.keys, right.keys) : (left.keys ?? right.keys);
    const firstKeyOf =
      left.firstKeyOf && right.firstKeyOf
        ? { ...left.firstKeyOf, keys: intersect(left.firstKeyOf.keys, right.firstKeyOf.keys) }
        : (left.firstKeyOf ?? right.firstKeyOf);
    if (keys?.size === 0 || firstKeyOf?.keys.size === 0) {
      return NONE;
    }
    return {
      filters: [...left.filters, ...right.filters],
      ...(keys && { keys }),
      ...(firstKeyOf && { firstKeyOf }),
      truncated: left.truncated || right.truncated,
    };
  }, ALL);

const or = (predicates: readonly Predicate[]): Predicate => {
  const alternatives = predicates.filter((predicate) => !isNone(predicate));
  const [first, ...others] = alternatives;
  if (!first) {
    return NONE;
  }
  if (alternatives.some(isAll)) {
    return ALL;
  }
  if (others.length === 0) {
    return first;
  }

  const path = first.firstKeyOf?.path;
  const memberships = alternatives
    .filter(({ firstKeyOf }) => firstKeyOf?.path === path)
    .map(membershipOf)
    .filter((filter) => filter !== undefined);
  const params = new Set(memberships.map(({ param }) => param));
  if (memberships.length < alternatives.length || params.size !== 1) {
    return UNSENT;
  }
  const [param] = params;
  return {
    ...ALL,
    filters: [{ param, op: 'in', values: [...new Set(memberships.flatMap(({ values }) => values))] }],
    ...(path !== undefined && {
      firstKeyOf: { path, keys: new Set(alternatives.flatMap(({ firstKeyOf }) => [...(firstKeyOf?.keys ?? [])])) },
    }),
  };
};

const not = (predicate: Predicate): Predicate => {
  if (isNone(predicate)) {
    return ALL;
  }
  if (isAll(predicate)) {
    return NONE;
  }
  const membership = membershipOf(predicate);
  return membership
    ? {
        filters: membership.values.map((value) => ({ param: membership.param, op: 'neq', values: [value] })),
        // The service also leaves out a row that has an excluded key after its first.
        truncated: predicate.firstKeyOf !== undefined && picksElement(predicate.firstKeyOf.path),
      }
    : UNSENT;
};

const intersect = (left: ReadonlySet<string>, right: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...left].filter((value) => right.has(value)));

/** Whether a path reads one element of an array. */
const picksElement = (path: string): boolean => path.split('.').some((segment) => /^\d+$/.test(segment));

const findField = (mapping: Mount.TypeMapping, property: string): Mount.FieldMapping | undefined =>
  mapping.fields.find((candidate) => candidate.field === property);

const refTarget = (field: RefMapping, context: Context) =>
  Mount.findRefTarget([context.mount, ...(context.mounts ?? [])], field.target);

/** The key a ref names, as the service spells it; undefined when it names no row the field can show. */
const toRefKey = (field: RefMapping, value: unknown, context: Context): string | undefined => {
  const eid = isEncodedReference(value) ? EID.tryParse(value['/']) : undefined;
  const row = context.resolveId((eid && EID.getEntityId(eid)) ?? '');
  // Another mount's row can have the same key, but `Row` never shows a ref to it.
  const target = refTarget(field, context);
  return row && target && row.key.length === 1 && isRowOf(row, target.mount, target.mapping)
    ? spellKey(target.mapping, row.key[0])
    : undefined;
};

/** The value the service stores for an ECHO value; undefined when no stored value can equal it. */
const toServiceValue = (field: ValueMapping, value: unknown): ServiceProfile.Scalar | undefined => {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
    return undefined;
  }
  if (field.kind === 'enum') {
    return value;
  }
  switch (field.codec) {
    case 'unix-ms':
    case 'unix-s': {
      const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
      return Number.isNaN(time) ? undefined : field.codec === 'unix-s' ? time / 1000 : time;
    }
    case 'string':
    case 'number':
    case 'boolean':
      // ECHO never converts a value to compare it.
      return typeof value === field.codec ? value : undefined;
    default:
      return value;
  }
};
