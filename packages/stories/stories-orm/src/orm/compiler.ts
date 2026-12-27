//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';

import { type QueryAST } from '@dxos/echo-protocol';

import { type FieldMapping, type Mount, type TypeMapping } from './mapping.ts';

/** Raised for a query shape the spike compiler does not translate. */
export class UnsupportedQueryError extends Data.TaggedError('UnsupportedQueryError')<{ message: string }> {}

/** A query over one mapped table, before it is rendered to SQL. */
export type Selection = {
  mapping: TypeMapping;
  where: string[];
  params: unknown[];
  order: string[];
  limit?: number;
  skip?: number;
};

export type CompiledQuery = {
  mapping: TypeMapping;
  sql: string;
  params: unknown[];
  /** Counts the rows the query matches, ignoring its limit and skip. */
  countSql: string;
  countParams: unknown[];
};

export type CompileOptions = {
  /** Resolves an ECHO id to the table and primary key it was derived from; undefined when the id was never seen. */
  resolve: (id: string) => { mapping: TypeMapping; key: unknown } | undefined;
};

type Fragment = { sql: string; params: unknown[] };

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

const literal = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** The SQL expression that yields a mapped field's value. */
const fieldExpression = (field: FieldMapping): string => {
  switch (field.kind) {
    case 'concat':
      return `(${field.columns.map(quote).join(` || ${literal(field.separator)} || `)})`;
    default:
      return quote(field.column);
  }
};

/** Converts a value written against the ECHO field into the value the column stores. */
const toColumnValue = (field: FieldMapping, value: unknown): unknown => {
  if (field.kind === 'enum') {
    const code = Object.entries(field.values).find(([, name]) => name === value)?.[0];
    return code === undefined ? null : Number(code);
  }
  return value;
};

const OPERATORS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

const findMapping = (mount: Mount, typename: string | null): TypeMapping => {
  const mapping = typename == null ? undefined : mount.types.find((type) => typename.includes(type.typename));
  if (!mapping) {
    throw new UnsupportedQueryError({ message: `No mapping for type: ${typename}` });
  }
  return mapping;
};

const findField = (mapping: TypeMapping, property: string): FieldMapping => {
  const field = mapping.fields.find((candidate) => candidate.field === property);
  if (!field) {
    throw new UnsupportedQueryError({ message: `Property is not mapped: ${mapping.typename}.${property}` });
  }
  return field;
};

/** The typename a filter selects, searched through conjunctions. */
const filterTypename = (filter: QueryAST.Filter): string | null => {
  switch (filter.type) {
    case 'object':
      return filter.typename;
    case 'and':
      return filter.filters.map(filterTypename).find((typename) => typename != null) ?? null;
    default:
      return null;
  }
};

const compileProperty = (field: FieldMapping, filter: QueryAST.Filter): Fragment => {
  const expression = fieldExpression(field);
  switch (filter.type) {
    case 'compare': {
      if (filter.value == null) {
        return { sql: `${expression} IS ${filter.operator === 'neq' ? 'NOT ' : ''}NULL`, params: [] };
      }
      return { sql: `${expression} ${OPERATORS[filter.operator]} ?`, params: [toColumnValue(field, filter.value)] };
    }
    case 'in':
      return {
        sql: `${expression} IN (${filter.values.map(() => '?').join(',')})`,
        params: filter.values.map((value) => toColumnValue(field, value)),
      };
    case 'range':
      return { sql: `${expression} BETWEEN ? AND ?`, params: [filter.from, filter.to] };
    case 'not': {
      const inner = compileProperty(field, filter.filter);
      return { sql: `NOT (${inner.sql})`, params: inner.params };
    }
    default:
      throw new UnsupportedQueryError({ message: `Property filter is not supported: ${filter.type}` });
  }
};

const combine = (fragments: Fragment[], operator: 'AND' | 'OR'): Fragment | undefined => {
  if (fragments.length === 0) {
    return undefined;
  }
  return {
    sql: fragments.map((fragment) => `(${fragment.sql})`).join(` ${operator} `),
    params: fragments.flatMap((fragment) => fragment.params),
  };
};

const compileFilter = (
  filter: QueryAST.Filter,
  mapping: TypeMapping,
  options: CompileOptions,
): Fragment | undefined => {
  switch (filter.type) {
    case 'object': {
      if (filter.typename != null && !filter.typename.includes(mapping.typename)) {
        throw new UnsupportedQueryError({ message: `Filter type does not match selection: ${filter.typename}` });
      }
      const fragments: Fragment[] = Object.entries(filter.props).map(([property, propertyFilter]) =>
        compileProperty(findField(mapping, property), propertyFilter),
      );
      if (filter.id && filter.id.length > 0) {
        const keys = filter.id
          .map((id) => options.resolve(id))
          .filter((row) => row?.mapping === mapping)
          .map((row) => row?.key);
        fragments.push(
          keys.length === 0
            ? { sql: '0', params: [] }
            : { sql: `${quote(mapping.key)} IN (${keys.map(() => '?').join(',')})`, params: keys },
        );
      }
      return combine(fragments, 'AND');
    }
    case 'text-search': {
      // A substring match cannot use an index, so this is a scan of the table.
      const fragments = mapping.fields
        .filter((field) => field.kind === 'column' || field.kind === 'concat')
        .map((field) => ({ sql: `${fieldExpression(field)} LIKE ?`, params: [`%${filter.text}%`] }));
      return combine(fragments, 'OR');
    }
    case 'and':
    case 'or': {
      const fragments = filter.filters
        .map((inner) => compileFilter(inner, mapping, options))
        .filter((fragment) => fragment !== undefined);
      return combine(fragments, filter.type === 'and' ? 'AND' : 'OR');
    }
    case 'not': {
      const inner = compileFilter(filter.filter, mapping, options);
      return inner && { sql: `NOT (${inner.sql})`, params: inner.params };
    }
    default:
      throw new UnsupportedQueryError({ message: `Filter is not supported: ${filter.type}` });
  }
};

const addFilter = (selection: Selection, filter: QueryAST.Filter, options: CompileOptions) => {
  const fragment = compileFilter(filter, selection.mapping, options);
  if (fragment) {
    selection.where.push(fragment.sql);
    selection.params.push(...fragment.params);
  }
};

const render = (selection: Selection, columns: string, paged = true): Fragment => {
  const parts = [`SELECT ${columns} FROM ${quote(selection.mapping.table)}`];
  if (selection.where.length > 0) {
    parts.push(`WHERE ${selection.where.map((clause) => `(${clause})`).join(' AND ')}`);
  }
  const params = [...selection.params];
  if (paged) {
    if (selection.order.length > 0) {
      parts.push(`ORDER BY ${selection.order.join(', ')}`);
    }
    if (selection.limit !== undefined || selection.skip !== undefined) {
      parts.push('LIMIT ? OFFSET ?');
      params.push(selection.limit ?? -1, selection.skip ?? 0);
    }
  }
  return { sql: parts.join(' '), params };
};

/** Starts a selection on `mapping` restricted to rows whose `column` is in a subquery's result. */
const semiJoin = (mapping: TypeMapping, column: string, anchor: Selection, anchorColumn: string): Selection => {
  const subquery = render(anchor, quote(anchorColumn));
  return { mapping, where: [`${quote(column)} IN (${subquery.sql})`], params: subquery.params, order: [] };
};

const compileSelection = (query: QueryAST.Query, mount: Mount, options: CompileOptions): Selection => {
  switch (query.type) {
    case 'select': {
      // An id carries no type, so a filter by id alone finds its table through the id.
      const byId = query.filter.type === 'object' ? options.resolve(query.filter.id?.[0] ?? '')?.mapping : undefined;
      const selection: Selection = {
        mapping: byId ?? findMapping(mount, filterTypename(query.filter)),
        where: [],
        params: [],
        order: [],
      };
      addFilter(selection, query.filter, options);
      return selection;
    }
    case 'filter': {
      const selection = compileSelection(query.selection, mount, options);
      addFilter(selection, query.filter, options);
      return selection;
    }
    case 'reference-traversal': {
      const anchor = compileSelection(query.anchor, mount, options);
      const field = findField(anchor.mapping, query.property);
      if (field.kind !== 'ref') {
        throw new UnsupportedQueryError({ message: `Property is not a reference: ${query.property}` });
      }
      const target = findMapping(mount, field.target);
      return semiJoin(target, target.key, anchor, field.column);
    }
    case 'incoming-references': {
      const anchor = compileSelection(query.anchor, mount, options);
      const source = findMapping(mount, query.typename);
      const field = source.fields.find(
        (candidate) =>
          candidate.kind === 'ref' &&
          candidate.target === anchor.mapping.typename &&
          (query.property == null || candidate.field === query.property),
      );
      if (field?.kind !== 'ref') {
        throw new UnsupportedQueryError({
          message: `No reference from ${source.typename} to ${anchor.mapping.typename}`,
        });
      }
      return semiJoin(source, field.column, anchor, anchor.mapping.key);
    }
    case 'order': {
      const selection = compileSelection(query.query, mount, options);
      for (const order of query.order) {
        if (order.kind === 'property') {
          const expression = fieldExpression(findField(selection.mapping, order.property));
          selection.order.push(`${expression} ${order.direction === 'desc' ? 'DESC' : 'ASC'}`);
        }
      }
      return selection;
    }
    case 'limit': {
      const selection = compileSelection(query.query, mount, options);
      selection.limit = query.limit;
      return selection;
    }
    case 'skip': {
      const selection = compileSelection(query.query, mount, options);
      selection.skip = query.skip;
      return selection;
    }
    case 'options':
    case 'from':
      return compileSelection(query.query, mount, options);
    default:
      throw new UnsupportedQueryError({ message: `Query clause is not supported: ${query.type}` });
  }
};

/** Translates an ECHO query into one SQL statement over the mount's foreign tables. */
export const compileQuery = (query: QueryAST.Query, mount: Mount, options: CompileOptions): CompiledQuery => {
  const selection = compileSelection(query, mount, options);
  const rows = render(selection, '*');
  const count = render(selection, 'count(*) AS total', false);
  return {
    mapping: selection.mapping,
    sql: rows.sql,
    params: rows.params,
    countSql: count.sql,
    countParams: count.params,
  };
};
