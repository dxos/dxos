//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';
import * as Result from 'effect/Result';

import { type QueryAST, isEncodedReference } from '@dxos/echo-protocol';
import { DXN, EID } from '@dxos/keys';

import * as Mount from '../Mount.ts';
import type * as RowId from '../RowId.ts';

export type Statement = { sql: string; params: unknown[] };

export type Compiled = {
  mapping: Mount.TypeMapping;
  statement: Statement;
  /** The order the rows come back in: each sort expression's alias and direction, ending with the key columns. */
  order: readonly { alias: string; direction: 'asc' | 'desc' }[];
  /** The answer is cut: a predicate or order names a field SQL cannot read, so no rows return, or `skip` is over its cap. */
  truncated: boolean;
};

export type CompileRequest = {
  mount: Mount.Mount;
  /** The mounts of the space, where the mapping a ref targets is found; `mount` alone when absent. */
  mounts?: readonly Mount.Mount[];
  query: QueryAST.Query;
  limit: number;
  after?: readonly unknown[];
  constrain?: { field?: string; keys: readonly RowId.RowKey[] };
  /** Finds the row an id names, for filters by id and by ref. */
  resolveId: (id: string) => RowId.Decoded | undefined;
};

/** Raised for a query shape the compiler does not translate. */
export class UnsupportedQueryError extends Data.TaggedError('UnsupportedQueryError')<{ message: string }> {}

/** Raised inside a filter or order for a field SQL cannot read; it cuts the answer rather than failing it. */
class UnreadableFieldError extends Data.TaggedError('UnreadableFieldError')<{ field: string }> {}

const MAX_ROWS = 1_000;
const MAX_SKIP = 10_000;

type Direction = QueryAST.OrderDirection;

type Fragment = { readonly sql: string; readonly params: readonly unknown[] };

type FragmentResult = Result.Result<Fragment, UnsupportedQueryError | UnreadableFieldError>;

/** A query over one mapped table, before it is rendered to SQL. */
type Selection = {
  readonly mapping: Mount.TypeMapping;
  readonly where: readonly Fragment[];
  readonly order: readonly { expression: Fragment; direction: Direction }[];
  readonly skip: number;
  readonly limit?: number;
  readonly unreadable: boolean;
};

type Context = Pick<CompileRequest, 'mount' | 'mounts' | 'resolveId'>;

const TRUE: Fragment = { sql: '1', params: [] };
const FALSE: Fragment = { sql: '0', params: [] };

const OPERATORS = { eq: '=', neq: 'IS NOT', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

/** Translates an ECHO query over one mapped type into one SQLite statement. */
export const compile = (request: CompileRequest): Result.Result<Compiled, UnsupportedQueryError> =>
  Result.map(compileSelection(request.query, request), (selection) => render(selection, request.limit));

const render = (selection: Selection, requestLimit: number): Compiled => {
  const { mapping } = selection;
  const keys = mapping.id.columns.map((column, index) => ({
    alias: `__key${index}`,
    expression: columnOf(mapping, column),
  }));
  const terms = selection.order.map(({ expression, direction }, index) => ({
    alias: `__o${index}`,
    expression,
    direction,
  }));

  const select = [
    ...selectColumns(mapping),
    ...keys.map(({ alias, expression }) => `CAST(${expression} AS TEXT) AS ${quote(alias)}`),
    ...terms.map(({ alias, expression }) => `${expression.sql} AS ${quote(alias)}`),
  ];
  const where = selection.unreadable ? FALSE : combine(selection.where, 'AND');
  const orderBy = [
    ...terms.map(({ alias, direction }) => `${quote(alias)} ${direction === 'desc' ? 'DESC' : 'ASC'}`),
    // The column and not its text alias, under which 10 sorts before 9.
    ...keys.map(({ expression }) => `${expression} ASC`),
  ];
  // SQLite reads a negative limit as no limit.
  const limit = Math.max(0, Math.trunc(Math.min(requestLimit, selection.limit ?? MAX_ROWS, MAX_ROWS)));

  return {
    mapping,
    statement: {
      sql: [
        `SELECT ${select.join(', ')}`,
        `FROM ${quote(mapping.table)}`,
        `WHERE ${where.sql}`,
        `ORDER BY ${orderBy.join(', ')}`,
        `LIMIT ${limit} OFFSET ${Math.min(selection.skip, MAX_SKIP)}`,
      ].join(' '),
      params: [...terms.flatMap(({ expression }) => expression.params), ...where.params],
    },
    order: [
      ...terms.map(({ alias, direction }) => ({ alias, direction })),
      ...keys.map(({ alias }) => ({ alias, direction: 'asc' as const })),
    ],
    truncated: selection.unreadable || selection.skip > MAX_SKIP,
  };
};

/** Every column `Row` reads, once each under its own name. */
const selectColumns = (mapping: Mount.TypeMapping): string[] => {
  const plain = new Set<string>(mapping.rowVersion?.kind === 'column' ? [mapping.rowVersion.column] : []);
  const refs = new Set<string>();
  for (const field of mapping.fields) {
    switch (field.kind) {
      case 'column':
      case 'enum':
        plain.add(field.column);
        break;
      case 'concat':
        field.columns.forEach((column) => plain.add(column));
        break;
      case 'ref':
        field.columns.forEach((column) => refs.add(column));
        break;
    }
  }

  return [
    ...Array.from(plain, (column) => `${columnOf(mapping, column)} AS ${quote(column)}`),
    // Text keeps a foreign key above 2^53 exact; a column another field reads must keep its own type.
    ...Array.from(refs)
      .filter((column) => !plain.has(column))
      .map((column) => `CAST(${columnOf(mapping, column)} AS TEXT) AS ${quote(column)}`),
  ];
};

const compileSelection = (query: QueryAST.Query, context: Context): Result.Result<Selection, UnsupportedQueryError> =>
  Result.gen(function* () {
    switch (query.type) {
      case 'select': {
        const mapping = yield* findMapping(query.filter, context);
        return yield* addFilter({ mapping, where: [], order: [], skip: 0, unreadable: false }, query.filter, context);
      }
      case 'filter': {
        const selection = yield* compileSelection(query.selection, context);
        yield* checkUnpaged(selection, query.type);
        return yield* addFilter(selection, query.filter, context);
      }
      case 'order': {
        const selection = yield* compileSelection(query.query, context);
        yield* checkUnpaged(selection, query.type);
        return yield* addOrder(selection, query.order);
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
        return query.options.deleted === 'only' ? { ...selection, where: [...selection.where, FALSE] } : selection;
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

const unsupported = (message: string): Result.Result<never, UnsupportedQueryError> =>
  Result.fail(new UnsupportedQueryError({ message }));

/** One statement applies its window last, so a clause outside the window would act on the wrong rows. */
const checkUnpaged = (selection: Selection, clause: string): Result.Result<void, UnsupportedQueryError> =>
  selection.limit !== undefined || selection.skip > 0
    ? unsupported(`Query clause is not supported after limit or skip: ${clause}`)
    : Result.succeed(undefined);

const addFilter = (
  selection: Selection,
  filter: QueryAST.Filter,
  context: Context,
): Result.Result<Selection, UnsupportedQueryError> =>
  cutIfUnreadable(
    selection,
    Result.map(compileFilter(filter, selection.mapping, context), (fragment) => ({
      ...selection,
      where: [...selection.where, fragment],
    })),
  );

const addOrder = (
  selection: Selection,
  orders: readonly QueryAST.Order[],
): Result.Result<Selection, UnsupportedQueryError> =>
  cutIfUnreadable(
    selection,
    Result.gen(function* () {
      const terms: { expression: Fragment; direction: Direction }[] = [];
      for (const order of orders) {
        if (order.kind !== 'property') {
          return yield* unsupported(`Query order is not supported: ${order.kind}`);
        }
        const field = yield* findField(selection.mapping, order.property);
        terms.push({ expression: yield* orderExpression(selection.mapping, field), direction: order.direction });
      }
      // The outer order dominates, and the inner one breaks its ties.
      return { ...selection, order: [...terms, ...selection.order] };
    }),
  );

const cutIfUnreadable = (
  selection: Selection,
  result: Result.Result<Selection, UnsupportedQueryError | UnreadableFieldError>,
): Result.Result<Selection, UnsupportedQueryError> => {
  if (Result.isSuccess(result)) {
    return Result.succeed(result.success);
  }
  return result.failure._tag === 'UnreadableFieldError'
    ? Result.succeed({ ...selection, unreadable: true })
    : Result.fail(result.failure);
};

const findMapping = (
  filter: QueryAST.Filter,
  context: Context,
): Result.Result<Mount.TypeMapping, UnsupportedQueryError> => {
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

/** The mappings a filter can match rows of; undefined when it names neither a type nor an id. */
const filterMappings = (filter: QueryAST.Filter, context: Context): readonly Mount.TypeMapping[] | undefined => {
  const { mount, resolveId } = context;
  switch (filter.type) {
    case 'object': {
      const { typename, id } = filter;
      if (typename !== null) {
        return mount.types.filter((mapping) => matchesType(mapping, typename)).slice(0, 1);
      }
      if (id && id.length > 0) {
        const rows = id.map(resolveId);
        return mount.types.filter((mapping) => rows.some((row) => row !== undefined && isRowOf(row, mount, mapping)));
      }
      return undefined;
    }
    case 'and':
      return (
        filter.filters
          .map((inner) => filterMappings(inner, context))
          .filter((mappings) => mappings !== undefined)
          // Ids that name no row here must not hide the type named beside them.
          .filter((mappings) => mappings.length > 0)
          .sort((left, right) => left.length - right.length)[0]
      );
    case 'or': {
      const alternatives = filter.filters.map((inner) => filterMappings(inner, context));
      const named = alternatives.filter((mappings) => mappings !== undefined);
      return named.length === alternatives.length ? [...new Set(named.flat())] : undefined;
    }
    default:
      return undefined;
  }
};

/** An unversioned type name matches every version. */
const matchesType = (mapping: Mount.TypeMapping, typename: string): boolean => {
  const dxn = DXN.tryMake(typename);
  if (!dxn || DXN.getName(dxn) !== mapping.typename) {
    return false;
  }
  const version = DXN.getVersion(dxn);
  return version === undefined || version === mapping.version;
};

const isRowOf = (row: RowId.Decoded, mount: Mount.Mount, mapping: Mount.TypeMapping): boolean =>
  row.mount.name === mount.name && row.mapping.typename === mapping.typename;

const compileFilter = (filter: QueryAST.Filter, mapping: Mount.TypeMapping, context: Context): FragmentResult =>
  Result.gen(function* () {
    switch (filter.type) {
      case 'object': {
        if (filter.foreignKeys && filter.foreignKeys.length > 0) {
          return yield* unsupported('Filter is not supported: object with foreignKeys');
        }
        if (filter.metaKey !== undefined) {
          return yield* unsupported('Filter is not supported: object with metaKey');
        }
        if (filter.typename !== null && !matchesType(mapping, filter.typename)) {
          return FALSE;
        }

        const fragments: Fragment[] = [];
        for (const [property, propertyFilter] of Object.entries(filter.props)) {
          const field = yield* findField(mapping, property);
          fragments.push(yield* compileProperty(propertyFilter, mapping, field, context));
        }
        if (filter.id && filter.id.length > 0) {
          fragments.push(compileIds(filter.id, mapping, context));
        }
        return combine(fragments, 'AND');
      }
      case 'text-search':
        if (filter.searchKind === 'vector') {
          return yield* unsupported('Filter is not supported: text-search of kind vector');
        }
        return compileTextSearch(filter.text, mapping);
      case 'and':
      case 'or': {
        const fragments: Fragment[] = [];
        for (const inner of filter.filters) {
          fragments.push(yield* compileFilter(inner, mapping, context));
        }
        return combine(fragments, filter.type === 'and' ? 'AND' : 'OR');
      }
      case 'not':
        return negate(yield* compileFilter(filter.filter, mapping, context));
      default:
        return yield* unsupported(`Filter is not supported: ${filter.type}`);
    }
  });

const compileProperty = (
  filter: QueryAST.Filter,
  mapping: Mount.TypeMapping,
  field: Mount.FieldMapping,
  context: Context,
): FragmentResult =>
  Result.gen(function* () {
    switch (filter.type) {
      case 'compare': {
        const expression = yield* fieldExpression(mapping, field);
        if (filter.value === null || filter.value === undefined) {
          switch (filter.operator) {
            case 'eq':
              return append(expression, 'IS NULL');
            case 'neq':
              return append(expression, 'IS NOT NULL');
            default:
              return FALSE;
          }
        }
        if (field.kind === 'enum') {
          const { operator, value } = filter;
          return operator === 'neq'
            ? negate(compileEnum(expression, field, (literal) => literal === value))
            : compileEnum(expression, field, (literal) => compareLiteral(operator, literal, value));
        }
        const value = toColumnValue(field, filter.value, context);
        if (value === undefined) {
          return filter.operator === 'neq' ? TRUE : FALSE;
        }
        return append(expression, `${OPERATORS[filter.operator]} ?`, [value]);
      }
      case 'in': {
        const expression = yield* fieldExpression(mapping, field);
        if (field.kind === 'enum') {
          return compileEnum(expression, field, (literal) => filter.values.includes(literal));
        }
        const values = filter.values
          .map((value) => toColumnValue(field, value, context))
          .filter((value) => value !== undefined);
        return values.length === 0 ? FALSE : append(expression, `IN (${values.map(() => '?').join(', ')})`, values);
      }
      case 'range': {
        const expression = yield* fieldExpression(mapping, field);
        if (field.kind === 'enum') {
          return compileEnum(
            expression,
            field,
            (literal) => compareLiteral('gte', literal, filter.from) && compareLiteral('lte', literal, filter.to),
          );
        }
        const from = toColumnValue(field, filter.from, context);
        const to = toColumnValue(field, filter.to, context);
        return from === undefined || to === undefined ? FALSE : append(expression, 'BETWEEN ? AND ?', [from, to]);
      }
      case 'and':
      case 'or': {
        const fragments: Fragment[] = [];
        for (const inner of filter.filters) {
          fragments.push(yield* compileProperty(inner, mapping, field, context));
        }
        return combine(fragments, filter.type === 'and' ? 'AND' : 'OR');
      }
      case 'not':
        return negate(yield* compileProperty(filter.filter, mapping, field, context));
      default:
        return yield* unsupported(`Property filter is not supported: ${filter.type}`);
    }
  });

/** Matches the rows of this mapping among `ids`; the ids of other tables match nothing here. */
const compileIds = (ids: readonly string[], mapping: Mount.TypeMapping, context: Context): Fragment => {
  const keys = ids
    .map(context.resolveId)
    .filter((row) => row !== undefined)
    .filter((row) => isRowOf(row, context.mount, mapping))
    .map(({ key }) => key);
  if (keys.length === 0) {
    return FALSE;
  }

  const [column, ...others] = mapping.id.columns;
  if (others.length === 0) {
    // One parameter, since a term or a parameter per key would hit SQLite's limits.
    return {
      sql: `${columnOf(mapping, column)} IN (SELECT value FROM json_each(?))`,
      params: [toJsonArray(keys.map(([value]) => value))],
    };
  }
  return combine(
    keys.map((key) =>
      combine(
        mapping.id.columns.map((name, index) => ({ sql: `${columnOf(mapping, name)} = ?`, params: [key[index]] })),
        'AND',
      ),
    ),
    'OR',
  );
};

/** A bigint is written as a JSON integer, which SQLite reads exactly to 64 bits. */
const toJsonArray = (values: RowId.RowKey): string =>
  `[${values.map((value) => (typeof value === 'bigint' ? String(value) : JSON.stringify(value))).join(',')}]`;

type EnumMapping = Extract<Mount.FieldMapping, { kind: 'enum' }>;

/** Selects the codes whose literal matches, since the codes themselves have an order ECHO does not see. */
const compileEnum = (expression: Fragment, field: EnumMapping, matches: (literal: string) => boolean): Fragment => {
  const codes = field.values.flatMap((literal, code) => (matches(literal) ? [code] : []));
  return codes.length === 0 ? FALSE : append(expression, `IN (${codes.map(() => '?').join(', ')})`, codes);
};

const compareLiteral = (
  operator: Exclude<QueryAST.FilterCompare['operator'], 'neq'>,
  literal: string,
  value: unknown,
): boolean => {
  if (typeof value !== 'string') {
    return false;
  }
  switch (operator) {
    case 'eq':
      return literal === value;
    case 'gt':
      return literal > value;
    case 'gte':
      return literal >= value;
    case 'lt':
      return literal < value;
    case 'lte':
      return literal <= value;
  }
};

const compileTextSearch = (text: string, mapping: Mount.TypeMapping): Fragment => {
  const pattern = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  const fragments: Fragment[] = [];
  for (const field of mapping.fields) {
    if (field.kind === 'column' || field.kind === 'concat') {
      const expression =
        field.kind === 'concat'
          ? concatExpression(mapping, field)
          : { sql: columnOf(mapping, field.column), params: [] };
      fragments.push(append(expression, "LIKE ? ESCAPE '\\'", [pattern]));
    }
  }
  return combine(fragments, 'OR');
};

const findField = (
  mapping: Mount.TypeMapping,
  property: string,
): Result.Result<Mount.FieldMapping, UnreadableFieldError> => {
  const field = mapping.fields.find((candidate) => candidate.field === property);
  return field ? Result.succeed(field) : Result.fail(new UnreadableFieldError({ field: property }));
};

/** The SQL expression that yields a field's value; fails for a field whose stored form SQL cannot compare. */
const fieldExpression = (
  mapping: Mount.TypeMapping,
  field: Mount.FieldMapping,
): Result.Result<Fragment, UnreadableFieldError> => {
  switch (field.kind) {
    case 'column':
      return field.codec === 'json' || field.codec === 'bytes'
        ? Result.fail(new UnreadableFieldError({ field: field.field }))
        : Result.succeed({ sql: columnOf(mapping, field.column), params: [] });
    case 'enum':
      return Result.succeed({ sql: columnOf(mapping, field.column), params: [] });
    case 'ref':
      return Result.succeed({ sql: columnOf(mapping, field.columns[0]), params: [] });
    case 'concat':
      return Result.succeed(concatExpression(mapping, field));
    case 'const': {
      const value = toScalar(field.value);
      return value === undefined
        ? Result.fail(new UnreadableFieldError({ field: field.field }))
        : Result.succeed({ sql: '?', params: [value] });
    }
  }
};

/** Like {@link fieldExpression}, but an enum sorts by the rank of its literal and not by its code. */
const orderExpression = (
  mapping: Mount.TypeMapping,
  field: Mount.FieldMapping,
): Result.Result<Fragment, UnreadableFieldError> => {
  if (field.kind !== 'enum' || field.values.length === 0) {
    return fieldExpression(mapping, field);
  }
  const ranked = [...new Set(field.values)].sort(compareUtf8);
  const branches = field.values.map((literal, code) => `WHEN ${code} THEN ${ranked.indexOf(literal)}`);
  return Result.succeed({ sql: `CASE ${columnOf(mapping, field.column)} ${branches.join(' ')} END`, params: [] });
};

/** The order of SQLite's `BINARY` collation, which `<` on UTF-16 strings differs from. */
const compareUtf8 = (left: string, right: string): number => {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  const difference = leftBytes.findIndex((byte, index) => byte !== rightBytes[index]);
  // A prefix, or an equal string, has no differing byte of its own.
  return difference === -1 || difference >= rightBytes.length
    ? leftBytes.length - rightBytes.length
    : leftBytes[difference] - rightBytes[difference];
};

/** Joins the columns that are not null, and is null when all are, as `Row` does. */
const concatExpression = (
  mapping: Mount.TypeMapping,
  field: Extract<Mount.FieldMapping, { kind: 'concat' }>,
): Fragment => {
  const columns = field.columns.map((column) => columnOf(mapping, column));
  const allNull = columns.map((column) => `${column} IS NULL`).join(' AND ');
  return {
    sql: `CASE WHEN ${allNull} THEN NULL ELSE concat_ws(?, ${columns.join(', ')}) END`,
    params: [field.separator],
  };
};

type Scalar = string | number | bigint;

/** The value the column stores for an ECHO value; undefined when no stored value can equal it. */
const toColumnValue = (
  field: Exclude<Mount.FieldMapping, EnumMapping>,
  value: unknown,
  context: Context,
): Scalar | undefined => {
  switch (field.kind) {
    case 'ref': {
      const eid = isEncodedReference(value) ? EID.tryParse(value['/']) : undefined;
      const row = context.resolveId((eid && EID.getEntityId(eid)) ?? '');
      // Another mount's row can have the same key, but `Row` never shows a ref to it.
      const target = Mount.findRefTarget([context.mount, ...(context.mounts ?? [])], field.target);
      return row && target && isRowOf(row, target.mount, target.mapping) ? row.key[0] : undefined;
    }
    case 'column':
      switch (field.codec) {
        case 'unix-ms':
          return toTime(value);
        case 'unix-s': {
          const time = toTime(value);
          return time === undefined ? undefined : time / 1000;
        }
        default:
          return toScalar(value);
      }
    default:
      return toScalar(value);
  }
};

const toTime = (value: unknown): number | undefined => {
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? undefined : time;
};

const toScalar = (value: unknown): Scalar | undefined => {
  switch (typeof value) {
    case 'string':
    case 'number':
    case 'bigint':
      return value;
    case 'boolean':
      // SQLite has no boolean, and its drivers refuse to bind one.
      return Number(value);
    default:
      return undefined;
  }
};

const append = (expression: Fragment, sql: string, params: readonly unknown[] = []): Fragment => ({
  sql: `${expression.sql} ${sql}`,
  params: [...expression.params, ...params],
});

const combine = (fragments: readonly Fragment[], operator: 'AND' | 'OR'): Fragment =>
  fragments.length === 0
    ? operator === 'AND'
      ? TRUE
      : FALSE
    : {
        sql: fragments.map((fragment) => `(${fragment.sql})`).join(` ${operator} `),
        params: fragments.flatMap((fragment) => fragment.params),
      };

/** A comparison with null is null, which ECHO counts as no match, so its negation must match. */
const negate = (fragment: Fragment): Fragment => ({
  sql: `NOT ifnull((${fragment.sql}), 0)`,
  params: fragment.params,
});

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

/** Qualified, since SQLite reads a bare quoted name it cannot resolve as a string, and prefers an alias in ORDER BY. */
const columnOf = (mapping: Mount.TypeMapping, column: string) => `${quote(mapping.table)}.${quote(column)}`;
