//
// Copyright 2026 DXOS.org
//

import { type Entity, Filter, type QueryAST } from '@dxos/echo';
import { type URI } from '@dxos/keys';

import { type Edge, type Entry, type Field, type Model } from './model.ts';

/** The arguments every list field takes, as GraphQL coerced them. */
export type ListArgs = { readonly [name: string]: unknown };

const OPERATORS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const all = (filters: QueryAST.Filter[]): QueryAST.Filter =>
  filters.length === 1 ? filters[0] : { type: 'and', filters };

/** The filter one scalar field's `{ eq, gt, in, … }` input asks for. */
const scalarFilter = (input: Record<string, unknown>): QueryAST.Filter | undefined => {
  const filters: QueryAST.Filter[] = [];
  for (const operator of OPERATORS) {
    if (input[operator] !== undefined && input[operator] !== null) {
      filters.push({ type: 'compare', operator, value: input[operator] });
    }
  }
  const values = input.in;
  if (Array.isArray(values)) {
    filters.push({ type: 'in', values });
  }
  return filters.length === 0 ? undefined : all(filters);
};

/**
 * The filter a `where` input asks for; `typename` is null inside a nested struct, which has no type of its own.
 */
const whereFilter = (
  fields: readonly Field[],
  typename: URI.URI | null,
  where: Record<string, unknown>,
): QueryAST.Filter => {
  const props: Record<string, QueryAST.Filter> = {};
  for (const field of fields) {
    const input = where[field.name];
    if (!isRecord(input)) {
      continue;
    }
    const filter = field.shape.kind === 'struct' ? whereFilter(field.shape.fields, null, input) : scalarFilter(input);
    if (filter) {
      props[field.name] = filter;
    }
  }
  // Only an entity has an id; inside a struct `id` is a property, read with the other fields above.
  const id = typename !== null && typeof where.id === 'string' ? [where.id] : undefined;
  const filters: QueryAST.Filter[] = [{ type: 'object', typename, props, ...(id ? { id } : {}) }];
  const nested = (input: unknown): QueryAST.Filter[] =>
    (Array.isArray(input) ? input : []).filter(isRecord).map((item) => whereFilter(fields, typename, item));
  if (Array.isArray(where.AND)) {
    filters.push(...nested(where.AND));
  }
  if (Array.isArray(where.OR)) {
    filters.push({ type: 'or', filters: nested(where.OR) });
  }
  if (isRecord(where.NOT)) {
    filters.push({ type: 'not', filter: whereFilter(fields, typename, where.NOT) });
  }
  return all(filters);
};

/** `offset` and `limit` as every list reads them: a negative one is zero. */
export const pageOf = (args: ListArgs): { offset?: number; limit?: number } => ({
  offset: typeof args.offset === 'number' ? Math.max(args.offset, 0) : undefined,
  limit: typeof args.limit === 'number' ? Math.max(args.limit, 0) : undefined,
});

type PropertyOrder = Extract<QueryAST.Order, { kind: 'property' }>;

const orderOf = (args: ListArgs): PropertyOrder[] =>
  (Array.isArray(args.orderBy) ? args.orderBy : []).filter(isRecord).flatMap((item) =>
    typeof item.field === 'string'
      ? [
          {
            kind: 'property' as const,
            property: item.field,
            direction: item.direction === 'desc' ? ('desc' as const) : ('asc' as const),
          },
        ]
      : [],
  );

/** Applies `orderBy`, `offset` and `limit`, in the order the engine needs them. */
const paginate = (query: QueryAST.Query, args: ListArgs): QueryAST.Query => {
  let result = query;
  const order = orderOf(args);
  if (order.length > 0) {
    result = { type: 'order', query: result, order };
  }
  const { offset, limit } = pageOf(args);
  if (offset !== undefined) {
    result = { type: 'skip', query: result, skip: offset };
  }
  if (limit !== undefined) {
    result = { type: 'limit', query: result, limit };
  }
  return result;
};

/**
 * The query behind a root field: every entity of the type that passes `where`.
 */
export const rootQuery = (entry: Entry, args: ListArgs): QueryAST.Query => {
  const filter: QueryAST.Filter = isRecord(args.where)
    ? whereFilter(entry.fields, entry.uri, args.where)
    : { type: 'object', typename: entry.uri, props: {} };
  return paginate({ type: 'select', filter }, args);
};

/**
 * The query behind a derived list field of the objects `ids`: their relations, or the objects that reference them.
 */
export const edgeQuery = (
  model: Model,
  edge: Edge,
  ids: readonly string[],
  args: ListArgs,
): QueryAST.Query | undefined => {
  const entry = model.get(edge.kind === 'relation' ? edge.relation : edge.source);
  if (!entry) {
    return undefined;
  }
  const anchor: QueryAST.Query = {
    type: 'select',
    filter: { type: 'object', typename: null, id: [...ids], props: {} },
  };
  const walked: QueryAST.Query =
    edge.kind === 'relation'
      ? {
          type: 'relation',
          anchor,
          direction: edge.direction,
          filter: { type: 'object', typename: entry.uri, props: {} },
        }
      : { type: 'incoming-references', anchor, property: edge.property, typename: entry.uri };
  const filtered: QueryAST.Query = isRecord(args.where)
    ? { type: 'filter', selection: walked, filter: whereFilter(entry.fields, entry.uri, args.where) }
    : walked;
  return paginate(filtered, args);
};

const isAbsent = (value: unknown): boolean => value === undefined || value === null;

const compare = (first: unknown, second: unknown): number => {
  if (first === second || (isAbsent(first) && isAbsent(second))) {
    return 0;
  }
  // A missing value sorts last, whatever the direction.
  if (isAbsent(first)) {
    return 1;
  }
  if (isAbsent(second)) {
    return -1;
  }
  // Code-unit order for strings, as the engine sorts them, so a list pages the same either way.
  if (typeof first === 'string' && typeof second === 'string') {
    return first < second ? -1 : 1;
  }
  return Number(first) - Number(second);
};

/**
 * Applies the list arguments to the targets of a list of references. They are read in memory, since a query
 * would drop a target in another space and a target the list names twice.
 */
export const selectRefs = <Target extends Entity.Unknown>(
  entry: Entry,
  targets: readonly Target[],
  args: ListArgs,
): Target[] => {
  const matches = isRecord(args.where)
    ? Filter.toPredicate(Filter.fromAst(whereFilter(entry.fields, entry.uri, args.where)))
    : undefined;
  const selected = matches ? targets.filter((target) => matches(target)) : [...targets];
  const order = orderOf(args);
  if (order.length > 0) {
    selected.sort((first, second) => {
      for (const { property, direction } of order) {
        const [left, right] = [Reflect.get(first, property), Reflect.get(second, property)];
        const result = compare(left, right);
        if (result !== 0) {
          return direction === 'desc' && !isAbsent(left) && !isAbsent(right) ? -result : result;
        }
      }
      return 0;
    });
  }
  const { offset = 0, limit } = pageOf(args);
  return selected.slice(offset, limit === undefined ? undefined : offset + limit);
};
