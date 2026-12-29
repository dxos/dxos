//
// Copyright 2026 DXOS.org
//

import { type QueryAST } from '@dxos/echo';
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

const orderOf = (args: ListArgs): QueryAST.Order[] =>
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
  if (typeof args.offset === 'number') {
    result = { type: 'skip', query: result, skip: args.offset };
  }
  if (typeof args.limit === 'number') {
    result = { type: 'limit', query: result, limit: args.limit };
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
 * The query behind a derived list field of the object `id`: its relations, or the objects that reference it.
 */
export const edgeQuery = (model: Model, edge: Edge, id: string, args: ListArgs): QueryAST.Query | undefined => {
  const entry = model.get(edge.kind === 'relation' ? edge.relation : edge.source);
  if (!entry) {
    return undefined;
  }
  const anchor: QueryAST.Query = { type: 'select', filter: { type: 'object', typename: null, id: [id], props: {} } };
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

/**
 * The query that filters and orders the objects a list of references names; undefined when the arguments ask
 * for neither, and the list stands as stored.
 */
export const refsQuery = (entry: Entry, ids: readonly string[], args: ListArgs): QueryAST.Query | undefined => {
  const order = orderOf(args);
  if (!isRecord(args.where) && order.length === 0) {
    return undefined;
  }
  const listed: QueryAST.Filter = { type: 'object', typename: entry.uri, id: [...ids], props: {} };
  const filter: QueryAST.Filter = isRecord(args.where)
    ? { type: 'and', filters: [listed, whereFilter(entry.fields, entry.uri, args.where)] }
    : listed;
  const query: QueryAST.Query = { type: 'select', filter };
  return order.length > 0 ? { type: 'order', query, order } : query;
};

/** Applies `offset` and `limit` to a list already read. */
export const page = <Item>(items: readonly Item[], args: ListArgs): Item[] => {
  const start = typeof args.offset === 'number' ? Math.max(args.offset, 0) : 0;
  return items.slice(start, typeof args.limit === 'number' ? start + Math.max(args.limit, 0) : undefined);
};
