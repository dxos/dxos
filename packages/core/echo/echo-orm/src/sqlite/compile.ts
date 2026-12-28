//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';
import * as Result from 'effect/Result';

import type { QueryAST } from '@dxos/echo-protocol';

import * as Limits from '../Limits.ts';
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
  onlyMapping,
  refKeyOf,
  refTarget,
  toTime,
  unsupported,
} from '../selection.ts';
import type * as SourceAdapter from '../SourceAdapter.ts';

export type Statement = { sql: string; params: unknown[] };

export type Compiled = {
  mapping: Mount.TypeMapping;
  statement: Statement;
  /** The order the rows come back in: each sort expression's alias and direction, ending with the key columns. */
  order: readonly {
    alias: string;
    direction: 'asc' | 'desc';
    /** The value is the decimal text of an integer, and sorts as that integer. */
    integer: boolean;
  }[];
  /** The answer is cut: a predicate or order names a field SQL cannot read, so no rows return, or `skip` is over its cap. */
  truncated: boolean;
};

/** Raised inside a filter or order for a field SQL cannot read, or cannot compare with the operand; it cuts the answer rather than failing it. */
class UnreadableFieldError extends Data.TaggedError('UnreadableFieldError')<{ field: string }> {}

type Direction = QueryAST.OrderDirection;

type Fragment = { readonly sql: string; readonly params: readonly unknown[] };

type FragmentResult = Result.Result<Fragment, SourceAdapter.UnsupportedQueryError | UnreadableFieldError>;

/** A query over one mapped table, before it is rendered to SQL. */
type Selection = {
  readonly mapping: Mount.TypeMapping;
  readonly where: readonly Fragment[];
  readonly order: readonly Omit<OrderTerm, 'alias'>[];
  readonly skip: number;
  readonly limit?: number;
  /** Nothing can match, since a needed field or window cannot be read. */
  readonly unreadable: boolean;
};

/** One term of the total order rows come back in. */
type OrderTerm = {
  readonly alias: string;
  readonly expression: Fragment;
  readonly direction: Direction;
  /** The value leaves and enters SQL as decimal text, as a double cannot hold every 64-bit integer. */
  readonly integer: boolean;
};

const TRUE: Fragment = { sql: '1', params: [] };
const FALSE: Fragment = { sql: '0', params: [] };

/** Overrides a column's own collation: ECHO tells `a` from `A`, and sources are merged by the bytes of their positions. */
const BYTE_ORDER = 'COLLATE BINARY';

const OPERATORS = { eq: '=', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

/** Translates an ECHO query over one mapped type into one SQLite statement. */
export const compile = (
  request: SourceAdapter.SourceQuery,
): Result.Result<Compiled, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const selection = yield* compileSelection(request.query, request);
    return yield* render(yield* addConstraint(selection, request.constrain, request), request);
  });

/** The keyset position of a row: its order values, then its key values, as the statement returned them. */
export const positionOf = (compiled: Compiled, row: Row.SqlRow): unknown[] =>
  compiled.order.map(({ alias }) => row[alias] ?? null);

const render = (
  selection: Selection,
  { limit: requestLimit, after }: Pick<SourceAdapter.SourceQuery, 'limit' | 'after'>,
): Result.Result<Compiled, SourceAdapter.UnsupportedQueryError> => {
  const { mapping } = selection;
  const keys = mapping.id.columns.map((column, index): OrderTerm => ({
    alias: `__key${index}`,
    expression: { sql: keyExpression(mapping, column), params: [] },
    direction: 'asc',
    integer: mapping.id.kind === 'integer',
  }));
  const terms = selection.order.map((term, index): OrderTerm => ({ alias: `__o${index}`, ...term }));
  const order = [...terms, ...keys];
  if (after && !selection.unreadable && after.length !== order.length) {
    return unsupported(`Position has ${after.length} values for an order of ${order.length} terms`);
  }

  const select = [
    ...selectColumns(mapping),
    ...order.map(({ alias, expression: { sql }, integer }) =>
      integer ? `CAST(${sql} AS TEXT) AS ${quote(alias)}` : `${sql} AS ${quote(alias)}`,
    ),
  ];
  const where = selection.unreadable
    ? FALSE
    : combine([...selection.where, ...(after ? [compileAfter(order, after)] : [])], 'AND');
  const orderBy = order.map(
    ({ alias, expression, direction, integer }) =>
      // The alias of an integer is text, under which 10 sorts before 9.
      `${integer ? expression.sql : quote(alias)} ${direction === 'desc' ? 'DESC' : 'ASC'}`,
  );
  // One row past the cap, so that a caller can tell a cut page from a complete one.
  const fetched = Limits.MAX_PAGE_ROWS + 1;
  // SQLite reads a negative limit as no limit.
  const limit = Math.max(0, Math.trunc(Math.min(requestLimit, selection.limit ?? fetched, fetched)));

  return Result.succeed({
    mapping,
    statement: {
      sql: [
        `SELECT ${select.join(', ')}`,
        `FROM ${quote(mapping.table)}`,
        `WHERE ${where.sql}`,
        `ORDER BY ${orderBy.join(', ')}`,
        `LIMIT ${limit} OFFSET ${after ? 0 : Math.min(selection.skip, Limits.MAX_SKIP)}`,
      ].join(' '),
      params: [...terms.flatMap(({ expression }) => expression.params), ...where.params],
    },
    order: order.map(({ alias, direction, integer }) => ({ alias, direction, integer })),
    truncated: selection.unreadable || selection.skip > Limits.MAX_SKIP,
  });
};

/** Matches the rows after `position`, given that SQLite sorts null below every value. */
const compileAfter = (order: readonly OrderTerm[], position: readonly unknown[]): Fragment =>
  order.reduceRight((rest: Fragment, { expression, direction, integer }, index) => {
    const placeholder = integer ? 'CAST(? AS INTEGER)' : '?';
    const value = position[index] ?? null;
    const past =
      value === null
        ? direction === 'asc'
          ? append(expression, 'IS NOT NULL')
          : FALSE
        : direction === 'asc'
          ? append(expression, `> ${placeholder}`, [value])
          : combine([append(expression, `< ${placeholder}`, [value]), append(expression, 'IS NULL')], 'OR');
    const tied = append(expression, `IS ${placeholder}`, [value]);
    return combine([past, combine([tied, rest], 'AND')], 'OR');
  }, FALSE);

/** Every column `Row` reads, once each under its own name. */
const selectColumns = (mapping: Mount.TypeMapping): string[] => {
  const plain = new Set<string>(mapping.rowVersion?.kind === 'column' ? [mapping.rowVersion.column] : []);
  // The columns that only codecs with a grammar read, which take a large integer as text.
  const decoded = new Set<string>();
  const refs = new Set<string>();
  for (const field of mapping.fields) {
    switch (field.kind) {
      case 'column':
        (Row.GRAMMAR_CODECS.has(field.codec) ? decoded : plain).add(field.column);
        break;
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
    ...Array.from(decoded)
      .filter((column) => !plain.has(column))
      .map((column) => `${exactColumn(columnOf(mapping, column))} AS ${quote(column)}`),
    // Text keeps a foreign key above 2^53 exact; a column another field reads must keep its own type.
    ...Array.from(refs)
      .filter((column) => !plain.has(column) && !decoded.has(column))
      .map((column) => `CAST(${columnOf(mapping, column)} AS TEXT) AS ${quote(column)}`),
  ];
};

/** `column` as every driver returns it whole: a large integer as its digits, and null for text with a zero byte. */
const exactColumn = (column: string): string =>
  [
    `CASE WHEN typeof(${column}) = 'integer' AND ${column} NOT BETWEEN ${Number.MIN_SAFE_INTEGER} AND ${Number.MAX_SAFE_INTEGER} THEN CAST(${column} AS TEXT)`,
    `WHEN typeof(${column}) = 'text' AND NOT ${isWhole(column)} THEN NULL ELSE ${column} END`,
  ].join(' ');

const compileSelection = (
  query: QueryAST.Query,
  context: Context,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    switch (query.type) {
      case 'select': {
        const mapping = yield* findMapping(query.filter, context);
        return yield* addFilter({ mapping, where: [], order: [], skip: 0, unreadable: false }, query.filter, context);
      }
      case 'filter': {
        const merged = mergeFilter(query);
        if (merged) {
          return yield* compileSelection(merged, context);
        }
        const selection = yield* compileSelection(query.selection, context);
        yield* checkUnpaged(selection, query.type);
        return yield* addFilter(selection, query.filter, context);
      }
      case 'order': {
        const selection = yield* compileSelection(query.query, context);
        yield* checkUnpaged(selection, query.type);
        return yield* addOrder(selection, query.order, context);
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
        return query.options.deleted === 'only' ? { ...selection, where: [...selection.where, FALSE] } : selection;
      }
      case 'from':
        if (query.from._tag === 'query') {
          return yield* unsupported('Query clause is not supported: from with a query');
        }
        return yield* compileSelection(query.query, context);
      case 'reference-traversal':
        return yield* compileReference(query, context);
      case 'incoming-references':
        return yield* compileIncoming(query, context);
      default:
        return yield* unsupported(`Query clause is not supported: ${query.type}`);
    }
  });

/** The rows that a ref field of the anchor's rows points at. */
const compileReference = (
  { anchor, property }: QueryAST.QueryReferenceTraversalClause,
  context: Context,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const source = yield* compileSelection(anchor, context);
    const field = source.mapping.fields.find((candidate) => candidate.field === property);
    if (field?.kind !== 'ref') {
      return yield* notRef(property);
    }
    const target = refTarget(field, context);
    if (target?.mount.name !== context.mount.name) {
      return yield* unsupported('Query clause is not supported across mounts: reference-traversal');
    }

    const { mapping } = target;
    const [key, ...others] = mapping.id.columns;
    // `Row` shows no ref to a row keyed by several columns.
    const join = others.length > 0 ? FALSE : semiJoin(columnOf(mapping, key), source, field.columns[0]);
    return joined(mapping, [join], source);
  });

/** The rows of another type with a ref to one of the anchor's rows. */
const compileIncoming = (
  { anchor, property, typename }: QueryAST.QueryIncomingReferencesClause,
  context: Context,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> =>
  Result.gen(function* () {
    const target = yield* compileSelection(anchor, context);
    const refsOf = (mapping: Mount.TypeMapping) =>
      mapping.fields
        .filter((field) => field.kind === 'ref')
        .filter((field) => {
          const candidate = refTarget(field, context);
          return (
            (property === null || field.field === property) &&
            candidate?.mount.name === context.mount.name &&
            candidate.mapping.typename === target.mapping.typename
          );
        });
    const mapping = yield* onlyMapping(
      context.mount.types.filter((type) => (typename === null ? refsOf(type).length > 0 : matchesType(type, typename))),
      context,
    );

    const [key, ...others] = target.mapping.id.columns;
    const joins =
      others.length > 0
        ? []
        : refsOf(mapping).map((field) => semiJoin(columnOf(mapping, field.columns[0]), target, key));
    const selection = joined(mapping, [combine(joins, 'OR')], target);
    return property === null
      ? selection
      : yield* cutIfUnreadable(
          selection,
          Result.map(findField(mapping, property), () => selection),
        );
  });

const isIntegerRef = (field: RefMapping, context: Context): boolean =>
  refTarget(field, context)?.mapping.id.kind === 'integer';

const joined = (mapping: Mount.TypeMapping, where: readonly Fragment[], anchor: Selection): Selection => ({
  mapping,
  where,
  order: [],
  skip: 0,
  // Capping the skip of an anchor would join rows it leaves out.
  unreadable: anchor.unreadable || anchor.skip > Limits.MAX_SKIP,
});

/** Matches where `expression` is a value of `column` in the rows of `selection`. */
const semiJoin = (expression: string, { mapping, where, order, skip, limit }: Selection, column: string): Fragment => {
  const filter = combine(where, 'AND');
  const from = `SELECT ${columnOf(mapping, column)} FROM ${quote(mapping.table)} WHERE ${filter.sql}`;
  if (limit === undefined && skip === 0) {
    return { sql: `${expression} ${BYTE_ORDER} IN (${from})`, params: filter.params };
  }

  const orderBy = [
    ...order.map((term) => `${term.expression.sql} ${term.direction === 'desc' ? 'DESC' : 'ASC'}`),
    ...mapping.id.columns.map((name) => `${keyExpression(mapping, name)} ASC`),
  ];
  // SQLite takes an offset only with a limit, and reads a negative one as none.
  const window = `LIMIT ${limit === undefined ? -1 : Math.max(0, Math.trunc(limit))} OFFSET ${skip}`;
  return {
    sql: `${expression} ${BYTE_ORDER} IN (${from} ORDER BY ${orderBy.join(', ')} ${window})`,
    params: [...filter.params, ...order.flatMap((term) => term.expression.params)],
  };
};

const addConstraint = (
  selection: Selection,
  constrain: SourceAdapter.SourceQuery['constrain'],
  context: Context,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> => {
  if (!constrain) {
    return Result.succeed(selection);
  }
  const { mapping } = selection;
  const { field: property, keys } = constrain;
  if (property === undefined) {
    return Result.succeed({ ...selection, where: [...selection.where, compileKeys(keys, mapping)] });
  }
  return cutIfUnreadable(
    selection,
    Result.gen(function* () {
      const field = yield* findField(mapping, property);
      if (field.kind !== 'ref') {
        return yield* notRef(property);
      }
      const fragment = compileRefKeys(
        mapping,
        field,
        keys.map(([value]) => value),
        context,
      );
      return { ...selection, where: [...selection.where, fragment] };
    }),
  );
};

const addFilter = (
  selection: Selection,
  filter: QueryAST.Filter,
  context: Context,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> =>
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
  context: Context,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> =>
  cutIfUnreadable(
    selection,
    Result.gen(function* () {
      const terms: Omit<OrderTerm, 'alias'>[] = [];
      for (const order of orders) {
        if (order.kind !== 'property') {
          return yield* unsupported(`Query order is not supported: ${order.kind}`);
        }
        const field = yield* findValue(selection.mapping, order.property);
        terms.push({
          expression: yield* orderExpression(selection.mapping, field, context),
          direction: order.direction,
          integer: field.kind === 'ref' && isIntegerRef(field, context),
        });
      }
      // The outer order dominates, and the inner one breaks its ties.
      return { ...selection, order: [...terms, ...selection.order] };
    }),
  );

const cutIfUnreadable = (
  selection: Selection,
  result: Result.Result<Selection, SourceAdapter.UnsupportedQueryError | UnreadableFieldError>,
): Result.Result<Selection, SourceAdapter.UnsupportedQueryError> => {
  if (Result.isSuccess(result)) {
    return Result.succeed(result.success);
  }
  return result.failure._tag === 'UnreadableFieldError'
    ? Result.succeed({ ...selection, unreadable: true })
    : Result.fail(result.failure);
};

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
          const field = yield* findValue(mapping, property);
          fragments.push(yield* compileProperty(propertyFilter, mapping, field, context));
        }
        if (filter.id && filter.id.length > 0) {
          fragments.push(compileKeys(keysOfIds(filter.id, mapping, context), mapping));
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
    if (field.kind === 'ref' && operandsOf(filter).some((value) => isQualifiedRef(field, value, context))) {
      return yield* Result.fail(new UnreadableFieldError({ field: field.field }));
    }
    switch (filter.type) {
      case 'compare': {
        const expression = yield* fieldExpression(mapping, field);
        // A null column is an absent field, and ECHO tells an absent field from one that holds null.
        if (filter.value === null) {
          return filter.operator === 'neq' ? TRUE : FALSE;
        }
        if (filter.value === undefined) {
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
        if (field.kind === 'ref') {
          if (filter.operator !== 'eq' && filter.operator !== 'neq') {
            // ECHO orders two numbers or two strings alone.
            return FALSE;
          }
          const matched = compileRefKeys(mapping, field, refKeysOf(field, [filter.value], context), context);
          return filter.operator === 'neq' ? negate(matched) : matched;
        }
        const { operator } = filter;
        const value = toColumnValue(field, filter.value, operator === 'eq' || operator === 'neq');
        if (value === undefined) {
          return operator === 'neq' ? TRUE : FALSE;
        }
        const compared = compileTyped(
          expression,
          field,
          filter.value,
          append(byBytes(expression, value), `${OPERATORS[operator === 'neq' ? 'eq' : operator]} ?`, [value]),
        );
        return operator === 'neq' ? negate(compared) : compared;
      }
      case 'in': {
        if (field.kind === 'ref') {
          return compileRefKeys(mapping, field, refKeysOf(field, toListedRefs(filter.values), context), context);
        }
        const expression = yield* fieldExpression(mapping, field);
        if (field.kind === 'enum') {
          return compileEnum(expression, field, (literal) => filter.values.includes(literal));
        }
        const fragments = Array.from(new Set(filter.values.map((value) => typeof value)), (type) => {
          const sameType = filter.values.filter((value) => typeof value === type);
          const values = sameType
            .map((value) => toColumnValue(field, value, true))
            .filter((value) => value !== undefined);
          return values.length === 0
            ? FALSE
            : compileTyped(
                expression,
                field,
                sameType[0],
                append(byBytes(expression, values[0]), `IN (${values.map(() => '?').join(', ')})`, values),
              );
        });
        return combine(fragments, 'OR');
      }
      case 'range': {
        if (field.kind === 'ref') {
          return FALSE;
        }
        const expression = yield* fieldExpression(mapping, field);
        if (field.kind === 'enum') {
          return compileEnum(
            expression,
            field,
            (literal) => compareLiteral('gte', literal, filter.from) && compareLiteral('lte', literal, filter.to),
          );
        }
        const from = toColumnValue(field, filter.from, false);
        const to = toColumnValue(field, filter.to, false);
        return from === undefined || to === undefined || typeof filter.from !== typeof filter.to
          ? FALSE
          : compileTyped(
              expression,
              field,
              filter.from,
              append(byBytes(expression, from), 'BETWEEN ? AND ?', [from, to]),
            );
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

/** The values a filter on a ref itself compares with; none for one by order, which matches no ref. */
const operandsOf = (filter: QueryAST.Filter): readonly unknown[] => {
  switch (filter.type) {
    case 'compare':
      return filter.operator === 'eq' || filter.operator === 'neq' ? [filter.value] : [];
    case 'in':
      return toListedRefs(filter.values);
    default:
      return [];
  }
};

/** Limits `comparison` to the rows whose field shows a value of the type of `operand`, as ECHO never converts one. */
const compileTyped = (
  expression: Fragment,
  field: Exclude<Mount.FieldMapping, EnumMapping | RefMapping>,
  operand: unknown,
  comparison: Fragment,
): Fragment => {
  const type = typeof operand;
  switch (field.kind) {
    case 'concat':
      return type === 'string' ? comparison : FALSE;
    case 'const':
      return type === typeof field.value ? comparison : FALSE;
    case 'column':
      switch (field.codec) {
        case 'string':
        case 'number':
        case 'boolean':
          return type === field.codec ? comparison : FALSE;
        case 'unix-ms':
        case 'unix-s':
          return comparison;
        default: {
          // Without a codec the row shows what the column stores, which has no boolean.
          const stored = type === 'string' ? "= 'text'" : type === 'number' ? "IN ('integer', 'real')" : undefined;
          return stored
            ? combine([{ sql: `typeof(${expression.sql}) ${stored}`, params: expression.params }, comparison], 'AND')
            : FALSE;
        }
      }
  }
};

const compileKeys = (keys: readonly RowId.RowKey[], mapping: Mount.TypeMapping): Fragment => {
  const [column, ...others] = mapping.id.columns;
  if (others.length === 0) {
    return matchKeys(
      columnOf(mapping, column),
      keys.map(([value]) => value),
      mapping.id.kind === 'integer',
    );
  }
  if (keys.length === 0) {
    return FALSE;
  }

  // As text on both sides, since a column's affinity would decide whether `1` equals `'1'`.
  const expressions = mapping.id.columns.map((name) => keyExpression(mapping, name));
  const values = mapping.id.columns.map((_, index) => `json_extract(value, '$[${index}]')`);
  return {
    sql: `(${expressions.join(', ')}) IN (SELECT ${values.join(', ')} FROM json_each(?))`,
    params: [JSON.stringify(keys.map((key) => key.map(String)))],
  };
};

/** The keys that encoded refs name, without those of rows the field cannot show. */
const refKeysOf = (field: RefMapping, values: readonly unknown[], context: Context): RowId.RowKey =>
  values.flatMap((value) => refKeyOf(field, value, context)?.[0] ?? []);

const compileRefKeys = (
  mapping: Mount.TypeMapping,
  field: RefMapping,
  keys: RowId.RowKey,
  context: Context,
): Fragment => matchKeys(columnOf(mapping, field.columns[0]), keys, isIntegerRef(field, context));

/** Matches the rows whose `column` shows one of `keys`, which are the texts of its values unless they are integers. */
const matchKeys = (column: string, keys: RowId.RowKey, integer: boolean): Fragment => {
  if (keys.length === 0) {
    return FALSE;
  }
  // A column with no affinity keeps a number apart from its text; the bare column lets SQLite use an index.
  const stored = inValues(column, keys.flatMap(storedForms));
  return integer
    ? stored
    : combine([stored, inValues(`CAST(${column} AS TEXT) ${BYTE_ORDER}`, keys.map(String))], 'AND');
};

/** The values a column may store for a key. */
const storedForms = (key: string | bigint): (string | number | bigint)[] => {
  const text = String(key);
  const value = /^-?\d+$/.test(text) ? BigInt(text) : Number(text);
  return typeof value === 'bigint' || Number.isFinite(value) ? [text, value] : [text];
};

/** One parameter, since a term or a parameter per value would hit SQLite's limits. */
const inValues = (expression: string, values: readonly (string | number | bigint)[]): Fragment => ({
  sql: `${expression} IN (SELECT value FROM json_each(?))`,
  params: [toJsonArray(values)],
});

/** A bigint is written as a JSON integer, which SQLite reads exactly to 64 bits. */
const toJsonArray = (values: readonly (string | number | bigint)[]): string =>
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
  // The pattern of a blank text would match every row.
  if (text.trim() === '') {
    return FALSE;
  }
  const pattern = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  const includesText = (value: string) => value.toLowerCase().includes(text.toLowerCase());
  const fragments = mapping.fields.map((field): Fragment => {
    switch (field.kind) {
      case 'concat':
        return append(concatExpression(mapping, field), "LIKE ? ESCAPE '\\'", [pattern]);
      case 'enum':
        return compileEnum({ sql: columnOf(mapping, field.column), params: [] }, field, includesText);
      case 'const':
        return typeof field.value === 'string' && includesText(field.value) ? TRUE : FALSE;
      case 'ref':
        return FALSE;
      case 'column': {
        if (isNumeric(field)) {
          return FALSE;
        }
        const column = columnOf(mapping, field.column);
        const shown = field.codec === 'string' ? decodedColumn(column, field.codec) : column;
        const like: Fragment = { sql: `${shown} LIKE ? ESCAPE '\\'`, params: [pattern] };
        // LIKE reads a number as text, but only the `string` codec shows it as text.
        const isText: Fragment = { sql: `typeof(${column}) = 'text'`, params: [] };
        return field.codec === 'string' ? like : combine([isText, like], 'AND');
      }
    }
  });
  return combine(fragments, 'OR');
};

const findField = (
  mapping: Mount.TypeMapping,
  property: string,
): Result.Result<Mount.FieldMapping, UnreadableFieldError> => {
  const field = mapping.fields.find((candidate) => candidate.field === property);
  return field ? Result.succeed(field) : Result.fail(new UnreadableFieldError({ field: property }));
};

/** Like {@link findField}, but also fails when the object can show another column's value at the path. */
const findValue = (
  mapping: Mount.TypeMapping,
  property: string,
): Result.Result<Mount.FieldMapping, UnreadableFieldError> =>
  movesInArray(mapping, property)
    ? Result.fail(new UnreadableFieldError({ field: property }))
    : findField(mapping, property);

/** The SQL expression that yields a field's value; fails for a field whose stored form SQL cannot compare. */
const fieldExpression = (
  mapping: Mount.TypeMapping,
  field: Mount.FieldMapping,
): Result.Result<Fragment, UnreadableFieldError> => {
  switch (field.kind) {
    case 'column':
      return field.codec === 'json' || field.codec === 'bytes'
        ? Result.fail(new UnreadableFieldError({ field: field.field }))
        : Result.succeed({ sql: decodedColumn(columnOf(mapping, field.column), field.codec), params: [] });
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

/**
 * A column's value as `Row` decodes it, with a boolean as 0 or 1 and a time in milliseconds.
 * It is null for a stored value outside the grammar of the codec, which `Row` leaves out.
 */
const decodedColumn = (column: string, codec: Exclude<Mount.Codec, 'json' | 'bytes'> | undefined): string => {
  switch (codec) {
    case 'string':
      return textOf(column);
    case 'number':
      return numberOf(column);
    case 'boolean':
      return `CASE ${column} ${BYTE_ORDER} WHEN 'true' THEN 1 WHEN 'false' THEN 0 ELSE ${numberOf(column)} <> 0 END`;
    case 'unix-ms':
      return timeOf(numberOf(column));
    case 'unix-s':
      return timeOf(`(${numberOf(column)}) * 1000`);
    case 'iso-date':
    case undefined:
      return column;
  }
};

/** Tells text without a zero byte, where drivers and functions of SQLite cut it. */
const isWhole = (column: string): string => `instr(${column}, char(0)) = 0`;

/** The SQL of `toText` in `Row`. */
const textOf = (column: string): string => {
  const integer = `CAST(${column} AS INTEGER)`;
  // A cast to text writes as many digits as the version of SQLite likes.
  const decimal = `printf('%!.${Row.MAX_DECIMAL_DIGITS}g', ${column})`;
  const real = [
    `WHEN abs(${column}) > ${Number.MAX_SAFE_INTEGER} THEN NULL`,
    // SQLite writes 1.0 where JS writes 1.
    `WHEN ${column} = ${integer} THEN CAST(${integer} AS TEXT)`,
    `WHEN abs(${column}) >= ${Row.MIN_TEXT_FRACTION} AND CAST(${decimal} AS REAL) = ${column} THEN ${decimal}`,
  ];
  return `CASE typeof(${column}) WHEN 'text' THEN CASE WHEN ${isWhole(column)} THEN ${column} END WHEN 'integer' THEN CAST(${column} AS TEXT) WHEN 'real' THEN CASE ${real.join(' ')} END END`;
};

/** The SQL of `toNumber` in `Row`. */
const numberOf = (column: string): string => {
  const unsigned = `substr(${column}, 1 + (substr(${column}, 1, 1) IN ('+', '-')))`;
  const isPlain = [
    `${unsigned} NOT GLOB '*[^0-9.]*'`,
    `${unsigned} GLOB '[0-9]*'`,
    `${unsigned} GLOB '*[0-9]'`,
    `${unsigned} NOT GLOB '*.*.*'`,
    isWhole(column),
  ].join(' AND ');
  const digits = Row.MAX_INTEGER_DIGITS;
  const text = [
    `WHEN NOT (${isPlain}) THEN NULL`,
    `WHEN instr(${column}, '.') > 0 THEN CASE WHEN length(${unsigned}) <= ${Row.MAX_DECIMAL_DIGITS + 1} THEN CAST(${column} AS REAL) END`,
    // By way of an integer, as a cast of long text to a real is not exact.
    `WHEN length(${unsigned}) < ${digits.length} OR (length(${unsigned}) = ${digits.length} AND ${unsigned} <= '${digits}') THEN CAST(CAST(${column} AS INTEGER) AS REAL)`,
  ];
  return `CASE typeof(${column}) WHEN 'integer' THEN CAST(${column} AS REAL) WHEN 'real' THEN CASE WHEN abs(${column}) < 9e999 THEN ${column} END WHEN 'text' THEN CASE ${text.join(' ')} END END`;
};

/** The SQL of `toTime` in `Row`, given the number of milliseconds. */
const timeOf = (millis: string): string =>
  `CASE WHEN (${millis}) BETWEEN ${Row.TIME_RANGE.min} AND ${Row.TIME_RANGE.max} THEN CAST(${millis} AS INTEGER) END`;

/** Like {@link fieldExpression}, but yields values that compare with those of another mapping of the type. */
const orderExpression = (
  mapping: Mount.TypeMapping,
  field: Mount.FieldMapping,
  context: Context,
): Result.Result<Fragment, UnreadableFieldError> => {
  if (field.kind === 'enum') {
    // As text, a literal that only another mapping has still finds its place.
    const branches = field.values.map((_, code) => `WHEN ${code} THEN ?`);
    return Result.succeed(
      branches.length === 0
        ? { sql: 'NULL', params: [] }
        : {
            sql: `CASE ${columnOf(mapping, field.column)} ${branches.join(' ')} END ${BYTE_ORDER}`,
            params: field.values,
          },
    );
  }
  if (field.kind === 'ref') {
    const [column] = field.columns;
    return Result.succeed({
      // A column that stores the integers as text would sort 10 before 9.
      sql: isIntegerRef(field, context)
        ? `CAST(${columnOf(mapping, column)} AS INTEGER)`
        : textExpression(mapping, column),
      params: [],
    });
  }
  return Result.map(fieldExpression(mapping, field), (expression) =>
    isNumeric(field) ? expression : append(expression, BYTE_ORDER),
  );
};

/** Whether a field is known to hold numbers; a column with no codec may hold text. */
const isNumeric = (field: Exclude<Mount.FieldMapping, EnumMapping | RefMapping>): boolean => {
  switch (field.kind) {
    case 'column':
      return (
        field.codec === 'number' || field.codec === 'boolean' || field.codec === 'unix-ms' || field.codec === 'unix-s'
      );
    case 'const':
      return typeof field.value !== 'string';
    case 'concat':
      return false;
  }
};

/** A key column as rows are ordered by it, which is also what its position holds. */
const keyExpression = (mapping: Mount.TypeMapping, column: string): string =>
  mapping.id.kind === 'integer' ? columnOf(mapping, column) : textExpression(mapping, column);

const textExpression = (mapping: Mount.TypeMapping, column: string): string =>
  `CAST(${columnOf(mapping, column)} AS TEXT) ${BYTE_ORDER}`;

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

/**
 * What {@link fieldExpression} yields for an ECHO value; undefined when it never yields it.
 * With `isExact`, for equality, also undefined for a time in another spelling than the row shows.
 */
const toColumnValue = (
  field: Exclude<Mount.FieldMapping, EnumMapping | RefMapping>,
  value: unknown,
  isExact: boolean,
): Scalar | undefined => {
  switch (field.kind) {
    case 'column':
      switch (field.codec) {
        case 'unix-ms':
        case 'unix-s':
          return toTime(value, isExact);
        default:
          return toScalar(value);
      }
    default:
      return toScalar(value);
  }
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

/** `expression` ready to compare with `value`, without the collation of its column. */
const byBytes = (expression: Fragment, value: Scalar): Fragment =>
  typeof value === 'string' ? append(expression, BYTE_ORDER) : expression;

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
