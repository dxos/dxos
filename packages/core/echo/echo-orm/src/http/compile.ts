//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';

import type { QueryAST } from '@dxos/echo-protocol';

import type * as Mount from '../Mount.ts';
import { matchesType, toListedRefs } from '../routing.ts';
import * as Row from '../Row.ts';
import type * as RowId from '../RowId.ts';
import {
  type Context,
  type RefMapping,
  addLimit,
  addSkip,
  checkUnpaged,
  findMapping,
  isQualifiedRef,
  keysOfIds,
  mergeFilter,
  movesInArray,
  notRef,
  refKeyOf,
  refTarget,
  toTime,
  unsupported,
} from '../selection.ts';
import type * as SourceAdapter from '../SourceAdapter.ts';
import { selectOf } from './record.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

/** An ECHO query as the list request that answers it, and what the adapter must do beside sending it. */
export type Compiled = {
  mapping: Mount.TypeMapping;
  /** `page` is `first`; the adapter sets it. */
  plan: ServiceProfile.HttpPlan;
  /** The fields to sort by, then the id columns, which have no `field`; `text` marks a sort on a string field. */
  order: readonly { field?: ValueField; direction: 'asc' | 'desc'; integer: boolean; text: boolean }[];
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
  /** What a row must also pass, as the service may match more than ECHO does. */
  checks: readonly Check[];
};

/** An `eq`, `neq` or `in` of the plan on text, in which a service may ignore case and ECHO never does. */
export type Check = { field: ValueMapping; filter: ServiceProfile.HttpFilter };

/** A field that shows a value of the row, and not another row. */
export type ValueField = Exclude<Mount.FieldMapping, RefMapping>;

/** What a filter asks of the service; every part must hold, and with no part at all every row matches. */
type Predicate = {
  readonly filters: readonly ServiceProfile.HttpFilter[];
  /** The keys a row must be among; empty when no row can match. */
  readonly keys?: ReadonlySet<string>;
  readonly firstKeyOf?: Compiled['firstKeyOf'];
  readonly checks: readonly Check[];
  /** The parts leave out some rows that match. */
  readonly truncated: boolean;
  /** The service cannot take the filter, so no row may be returned for it. */
  readonly unsent?: boolean;
  /** The service matches any element of a list of which the field shows one, so only the negation can be sent. */
  readonly anyElement?: boolean;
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

type ValueMapping = Extract<Mount.FieldMapping, { kind: 'column' | 'enum' }>;

/** The codecs whose values a service orders as ECHO does; text has an order of the service's own. */
/** A calendar date with no time of day. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const ORDERED_CODECS: ReadonlySet<Mount.Codec> = new Set(['number', 'unix-ms', 'unix-s', 'iso-date']);

/** The codecs whose stored values are all integers; the `number` codec also reads decimals. */
const INTEGER_CODECS: ReadonlySet<Mount.Codec> = new Set(['unix-ms', 'unix-s']);

/** Where a filter is compiled, and what the service can compare. */
type HttpContext = Context & { readonly inclusiveBounds: boolean };

const ALL: Predicate = { filters: [], checks: [], truncated: false };
const NONE: Predicate = { filters: [], checks: [], keys: new Set(), truncated: false };

/** Stands for a filter that cannot be sent; unlike `NONE`, its negation is not known to match every row. */
const UNSENT: Predicate = { filters: [], checks: [], truncated: true, unsent: true };

/** Translates an ECHO query over one mapped type into one list request of a web API. */
export const compile = (
  request: SourceAdapter.SourceQuery,
  profile: ServiceProfile.ServiceProfile,
): Result.Result<Compiled, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const context: HttpContext = { ...request, inclusiveBounds: profile.inclusiveBounds === true };
    const selection = yield* compileSelection(request.query, context);
    const { mapping, order, skip } = selection;
    const constraint = yield* compileConstraint(request.constrain, mapping, request);
    const where = and([selection.where, constraint]);
    // Rows that fail a predicate must not pass for an answer, so it is cut instead.
    const cut = where.unsent || where.anyElement || skip > profile.maxOffset;
    const { filters, checks, keys, firstKeyOf, truncated } = cut ? { ...NONE, truncated: true } : where;
    const limit = Math.max(0, Math.trunc(Math.min(request.limit, selection.limit ?? request.limit)));
    // A row is checked and ordered here by these fields, so a partial read holds them too.
    const read = new Set([...checks, ...order].flatMap(({ field }) => (field ? [field.field] : [])));

    return {
      mapping,
      plan: {
        collection: mapping.table,
        select: selectOf(mapping, request.detail, read),
        filters,
        order: order.map(({ param, direction }) => ({ param, direction })),
        page: { kind: 'first' },
        pageSize: Math.min(limit, profile.maxPageSize),
      },
      order: [
        ...order.map(({ field, direction, integer, text }) => ({ field, direction, integer, text })),
        // The service breaks ties itself, so the id has no sort key in the plan.
        ...mapping.id.columns.map(() => ({
          direction: 'asc' as const,
          integer: mapping.id.kind === 'integer',
          text: false,
        })),
      ],
      limit,
      skip,
      truncated,
      checks,
      ...(keys && { keys: [...keys] }),
      ...(firstKeyOf && { firstKeyOf }),
    };
  });

/** A key as the service writes it in a filter or an address: with what follows the last `/` of the prefix it was stripped of. */
export const spellKey = (mapping: Mount.TypeMapping, key: string | bigint): string => {
  const { strip } = mapping.id;
  if (strip === undefined) {
    return String(key);
  }
  // Only the prefix is cut, as a key can hold a `/` of its own.
  return `${strip.slice(strip.lastIndexOf('/') + 1)}${key}`;
};

const compileSelection = (
  query: QueryAST.Query,
  context: HttpContext,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    switch (query.type) {
      case 'select': {
        const mapping = yield* findMapping(query.filter, context);
        return { mapping, where: compileFilter(query.filter, mapping, context), order: [], skip: 0 };
      }
      case 'filter': {
        const merged = mergeFilter(query);
        if (merged) {
          return yield* compileSelection(merged, context);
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
        return addLimit(selection, query.limit);
      }
      case 'skip': {
        const selection = yield* compileSelection(query.query, context);
        return addSkip(selection, query.skip);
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

const compileOrder = (
  order: QueryAST.Order,
  mapping: Mount.TypeMapping,
): Result.Result<OrderTerm, SourceAdapter.UnsupportedQueryError> => {
  if (order.kind !== 'property') {
    return unsupported(`Query order is not supported: ${order.kind}`);
  }
  const { property, direction } = order;
  if (movesInArray(mapping, property)) {
    return unsupported(`Query order names a list element that can move: ${property}`);
  }
  const field = findField(mapping, property);
  if (field?.kind === 'enum') {
    // The service orders by code and ECHO by literal, so a merge with other sources would be wrong.
    return unsupported(`Query order names an enum field: ${property}`);
  }
  if (field?.kind === 'ref' || (field?.kind === 'column' && Row.isOpaque(field.codec))) {
    // The row shows the ref or the encoded value, which has no order that the service or another source shares.
    return unsupported(`Query order names a field with no order of its own: ${property}`);
  }
  if (!field || field.kind === 'const' || field.sort === undefined) {
    return unsupported(`Query order names a field with no sort parameter: ${property}`);
  }
  return Result.succeed({
    param: field.sort,
    field,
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
    return notRef(property);
  }
  if (field?.filter === undefined) {
    return Result.succeed(UNSENT);
  }
  const target = refTarget(field, context);
  // `Row` shows no ref to a row that no mount maps, or that several columns key.
  const targets = target?.mapping.id.columns.length === 1 ? keys.map(([key]) => spellKey(target.mapping, key)) : [];
  return Result.succeed(compileRef(field, field.filter, 'in', targets));
};

const compileFilter = (filter: QueryAST.Filter, mapping: Mount.TypeMapping, context: HttpContext): Predicate => {
  switch (filter.type) {
    case 'object': {
      if (filter.typename !== null && !matchesType(mapping, filter.typename)) {
        return NONE;
      }
      const predicates = Object.entries(filter.props).map(([property, propertyFilter]) => {
        const field = movesInArray(mapping, property) ? undefined : findField(mapping, property);
        return field ? compileProperty(propertyFilter, field, context) : UNSENT;
      });
      if (filter.id && filter.id.length > 0) {
        predicates.push(compileKeys(keysOfIds(filter.id, mapping, context), mapping));
      }
      if ((filter.foreignKeys && filter.foreignKeys.length > 0) || filter.metaKey !== undefined) {
        predicates.push(UNSENT);
      }
      return and(predicates);
    }
    case 'text-search':
      return compileTextSearch(filter, mapping);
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

const compileProperty = (filter: QueryAST.Filter, field: Mount.FieldMapping, context: HttpContext): Predicate => {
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
    case 'contains':
      return field.kind === 'ref' && field.many && field.filter !== undefined
        ? compileRefValues(field, field.filter, 'eq', [filter.value], context)
        : UNSENT;
    case 'range':
      return typeof filter.from !== typeof filter.to
        ? NONE
        : and([compileValues(field, 'gte', [filter.from], context), compileValues(field, 'lte', [filter.to], context)]);
    case 'text-search':
      return compileTextSearch(filter, field);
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
  op: Exclude<ServiceProfile.HttpFilter['op'], 'neq' | 'search' | 'prefix'>,
  values: readonly unknown[],
  context: HttpContext,
): Predicate => {
  const isMembership = op === 'eq' || op === 'in';
  // The row shows an array, which ECHO never finds equal to a ref.
  if (field.kind === 'ref' && field.many && isMembership) {
    return NONE;
  }
  // ECHO orders two numbers or two strings alone.
  if (field.kind === 'ref' && !isMembership) {
    return NONE;
  }
  if (field.kind === 'const' || field.kind === 'concat' || field.filter === undefined) {
    return UNSENT;
  }
  if (field.kind === 'ref') {
    return op === 'in'
      ? compileRefValues(field, field.filter, op, toListedRefs(values), context)
      : compileRefValues(field, field.filter, 'eq', values, context);
  }
  // The codes of an enum have an order that ECHO does not see.
  if (field.kind === 'enum' ? !isMembership : Row.isOpaque(field.codec)) {
    return UNSENT;
  }
  // With no codec the row shows what the service stores, whose type is not known; it never shows null.
  if (
    field.kind === 'column' &&
    field.codec === undefined &&
    values.some((value) => typeof value !== 'string' && !(isMembership && value === null))
  ) {
    return UNSENT;
  }
  const stored = new Set(values.flatMap((value) => toServiceValues(field, value, isMembership)));
  if (stored.size === 0) {
    return NONE;
  }
  if (!isMembership && !(field.kind === 'column' && field.codec && ORDERED_CODECS.has(field.codec))) {
    return UNSENT;
  }
  const codec = field.kind === 'column' ? field.codec : undefined;
  // A service with exclusive bounds alone could only shift these, which would let decimals and times of day through.
  const isInclusive = op === 'gte' || op === 'lte';
  if ((codec === 'number' || codec === 'iso-date') && isInclusive && !context.inclusiveBounds) {
    return UNSENT;
  }
  // A service reads a date with no time as the whole day, which holds times that sort after the date itself.
  if (
    op === 'lte' &&
    codec === 'iso-date' &&
    [...stored].some((value) => typeof value === 'string' && DAY.test(value))
  ) {
    return UNSENT;
  }
  const isInteger = codec !== undefined && INTEGER_CODECS.has(codec);
  const filter: ServiceProfile.HttpFilter = {
    param: field.filter,
    op: op === 'eq' && stored.size > 1 ? 'in' : op,
    values: [...stored],
    ...(isInteger && { integer: true, ...toExclusive(op, [...stored][0]) }),
  };
  const showsText = field.kind === 'enum' || codec === undefined || codec === 'string' || codec === 'iso-date';
  return {
    ...ALL,
    filters: [filter],
    checks: isMembership && showsText ? [{ field, filter }] : [],
    anyElement: picksElement(field.column),
  };
};

/** An inclusive bound that lies between two integers, as the exclusive bound at the integer beyond it. */
const toExclusive = (
  op: ServiceProfile.HttpFilter['op'],
  bound: ServiceProfile.Scalar,
): Pick<ServiceProfile.HttpFilter, 'op' | 'values'> | undefined => {
  if ((op !== 'gte' && op !== 'lte') || typeof bound !== 'number' || Number.isInteger(bound)) {
    return undefined;
  }
  return op === 'gte' ? { op: 'gt', values: [Math.floor(bound)] } : { op: 'lt', values: [Math.ceil(bound)] };
};

/** Compares a ref with encoded refs. */
const compileRefValues = (
  field: RefMapping,
  param: string,
  op: 'eq' | 'in',
  values: readonly unknown[],
  context: Context,
): Predicate =>
  values.some((value) => isQualifiedRef(field, value, context))
    ? UNSENT
    : compileRef(field, param, op, toRefKeys(field, values, context));

const compileRef = (field: RefMapping, param: string, op: 'eq' | 'in', targets: readonly string[]): Predicate => {
  const keys = new Set(targets);
  return keys.size === 0
    ? NONE
    : {
        ...ALL,
        filters: [{ param, op, values: [...keys] }],
        // The service matches any key of a list, and a single ref shows only the first.
        ...(field.many
          ? { anyElement: leavesOutKeys(field.columns[0]) }
          : { firstKeyOf: { path: field.columns[0], keys } }),
      };
};

const compileKeys = (keys: readonly RowId.RowKey[], mapping: Mount.TypeMapping): Predicate =>
  mapping.id.columns.length === 1
    ? { ...ALL, keys: new Set(keys.map(([key]) => spellKey(mapping, key))) }
    : // A service addresses a record by one value.
      UNSENT;

/** Finds text in the one field `target`, or in any field of the mapping `target`. */
const compileTextSearch = (
  { text, searchKind }: QueryAST.FilterTextSearch,
  target: Mount.FieldMapping | Mount.TypeMapping,
): Predicate => {
  // A blank text would match every row.
  if (text.trim() === '') {
    return NONE;
  }
  if (searchKind === 'vector') {
    return UNSENT;
  }
  if (!('fields' in target)) {
    return searchField(target, text);
  }
  const named = target.fields.filter(namesSearch);
  // With no field to search, the text is looked for in none of them.
  const candidates = (named.length > 0 ? named : target.fields)
    .map((candidate) => searchField(candidate, text))
    .filter((predicate) => !isNone(predicate));
  const found = candidates.find((predicate) => !predicate.unsent);
  // Two filters would both have to hold, so rows that match only in another field are missing.
  return found ? { ...found, truncated: candidates.length > 1 } : UNSENT;
};

/** A mount names the text fields a search of its service covers, and a search of a row is one of those fields. */
const namesSearch = (field: Mount.FieldMapping): boolean =>
  (field.kind !== 'column' && field.kind !== 'concat') || field.search !== undefined || field.prefix !== undefined;

/** Finds text in what one field shows. */
const searchField = (field: Mount.FieldMapping, text: string): Predicate => {
  switch (field.kind) {
    case 'ref':
      return NONE;
    case 'enum':
      return UNSENT;
    case 'const':
      return typeof field.value === 'string' && field.value.toLowerCase().includes(text.toLowerCase()) ? UNSENT : NONE;
    case 'concat':
      return searchPaths(field, field.columns, text);
    case 'column':
      switch (field.codec) {
        case 'number':
        case 'boolean':
        case 'unix-ms':
        case 'unix-s':
          return NONE;
        case 'string':
        case undefined:
          return searchPaths(field, [field.column], text);
        default:
          return UNSENT;
      }
  }
};

const searchPaths = (
  { search, prefix }: { search?: string; prefix?: string },
  paths: readonly string[],
  text: string,
): Predicate => {
  const param = prefix ?? search;
  return param === undefined || paths.some(picksElement)
    ? UNSENT
    : { ...ALL, filters: [{ param, op: prefix === undefined ? 'search' : 'prefix', values: [text] }] };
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

/** Whether a predicate cannot stand beside another one that must hold too. */
const cannotJoin = ({ unsent, anyElement }: Predicate): boolean => Boolean(unsent || anyElement);

const and = (predicates: readonly Predicate[]): Predicate =>
  predicates.reduce((left, right) => {
    if (isNone(left) || isNone(right)) {
      return isNone(left) ? left : right;
    }
    if (isAll(left) || isAll(right)) {
      return isAll(left) ? right : left;
    }
    // Only one ref's first key can be checked.
    const samePath = left.firstKeyOf?.path === right.firstKeyOf?.path;
    if (cannotJoin(left) || cannotJoin(right) || (left.firstKeyOf && right.firstKeyOf && !samePath)) {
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
      checks: [...left.checks, ...right.checks],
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
  // A row is checked in one field, so two that share a parameter cannot be told apart.
  const fields = new Set(alternatives.map(({ checks: [check] }) => check?.field));
  if (memberships.length < alternatives.length || params.size !== 1 || fields.size !== 1) {
    return UNSENT;
  }
  const [param] = params;
  const [field] = fields;
  const filter: ServiceProfile.HttpFilter = {
    param,
    op: 'in',
    values: [...new Set(memberships.flatMap(({ values }) => values))],
  };
  return {
    ...ALL,
    filters: [filter],
    checks: field ? [{ field, filter }] : [],
    anyElement: alternatives.some(({ anyElement }) => anyElement),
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
  if (!membership) {
    return UNSENT;
  }
  const filters = membership.values.map((value): ServiceProfile.HttpFilter => ({
    param: membership.param,
    op: 'neq',
    values: [value],
  }));
  return {
    filters,
    checks: predicate.checks.flatMap(({ field }) => filters.map((filter) => ({ field, filter }))),
    truncated: Boolean(
      // The service also leaves out a row that has an excluded value in another element.
      predicate.anyElement ||
      (predicate.firstKeyOf !== undefined && picksElement(predicate.firstKeyOf.path)) ||
      // It may leave out one that differs from the value in case alone; the codes of an enum have no case.
      predicate.checks.some(({ field }) => field.kind === 'column'),
    ),
  };
};

const intersect = (left: ReadonlySet<string>, right: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...left].filter((value) => right.has(value)));

/** Whether a path reads one element of an array. */
const picksIndex = (path: string): boolean => path.split('.').some((segment) => /^\d+$/.test(segment));

/** Whether a `many` ref leaves out keys its service matches; `toRow` reads nothing at a path with two `*`. */
const leavesOutKeys = (path: string): boolean =>
  picksIndex(path) || path.split('.').filter((segment) => segment === '*').length > 1;

/** Whether a field that shows one value leaves out others its service matches; a `*` shows it no value at all. */
const picksElement = (path: string): boolean => picksIndex(path) || path.split('.').includes('*');

const findField = (mapping: Mount.TypeMapping, property: string): Mount.FieldMapping | undefined =>
  mapping.fields.find((candidate) => candidate.field === property);

/** The keys that refs name; none for a value that names no row the field can show. */
const toRefKeys = (field: RefMapping, values: readonly unknown[], context: Context): string[] =>
  values.map((value) => toRefKey(field, value, context)).filter((key) => key !== undefined);

/** The key a ref names, as the service spells it; undefined when it names no row the field can show. */
const toRefKey = (field: RefMapping, value: unknown, context: Context): string | undefined => {
  const key = refKeyOf(field, value, context);
  const target = refTarget(field, context);
  return key?.length === 1 && target ? spellKey(target.mapping, key[0]) : undefined;
};

/** The values the service stores for an ECHO value; with `isExact`, none when the field never shows that value. */
const toServiceValues = (field: ValueMapping, value: unknown, isExact: boolean): ServiceProfile.Scalar[] => {
  if (field.kind === 'enum') {
    return field.values.flatMap((literal, code) => (literal === value ? [code] : []));
  }
  // ECHO never converts a value to compare it, and a URL does not tell 5 from '5'.
  switch (field.codec) {
    case 'unix-ms':
    case 'unix-s': {
      const time = toTime(value, isExact);
      if (time === undefined) {
        return [];
      }
      const stored = field.codec === 'unix-s' ? time / 1000 : time;
      // A service stores whole seconds.
      return isExact && !Number.isInteger(stored) ? [] : [stored];
    }
    case 'number':
      return typeof value === 'number' ? [value] : [];
    case 'boolean':
      return typeof value === 'boolean' ? [value] : [];
    default:
      return typeof value === 'string' ? [value] : [];
  }
};
