//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';

import { type QueryAST, isEncodedReference } from '@dxos/echo-protocol';
import { EID } from '@dxos/keys';

import * as Mount from './Mount.ts';
import { filterMappings, isRowOf } from './routing.ts';
import * as Row from './Row.ts';
import * as RowId from './RowId.ts';
import * as SourceAdapter from './SourceAdapter.ts';

/** Where a compiler resolves the types, refs and ids of a query. */
export type Context = Pick<SourceAdapter.SourceQuery, 'mount' | 'mounts' | 'resolveId' | 'spaceId'>;

export type RefMapping = Extract<Mount.FieldMapping, { kind: 'ref' }>;

/** The rows a query's own `limit` and `skip` clauses leave. */
export type Window = { readonly skip: number; readonly limit?: number };

export const unsupported = (message: string): Result.Result<never, SourceAdapter.UnsupportedQueryError> =>
  Result.fail(new SourceAdapter.UnsupportedQueryError({ message }));

export const notRef = (property: string) => unsupported(`Query property is not a mapped ref: ${property}`);

/** A source applies its window last, so a clause outside the window would act on the wrong rows. */
export const checkUnpaged = (
  window: Window,
  clause: string,
): Result.Result<void, SourceAdapter.UnsupportedQueryError> =>
  window.limit !== undefined || window.skip > 0
    ? unsupported(`Query clause is not supported after limit or skip: ${clause}`)
    : Result.succeed(undefined);

export const addLimit = <Selection extends Window>(selection: Selection, limit: number): Selection => ({
  ...selection,
  limit: Math.min(selection.limit ?? limit, limit),
});

export const addSkip = <Selection extends Window>(selection: Selection, count: number): Selection => {
  const skip = Math.max(0, Math.trunc(count));
  return {
    ...selection,
    skip: selection.skip + skip,
    // A skip outside a limit drops rows of that window rather than moving it.
    limit: selection.limit === undefined ? undefined : selection.limit - skip,
  };
};

/** A filter directly around a selection as one filter, so that a type named by either part gives the table for both. */
export const mergeFilter = ({ selection, filter }: QueryAST.QueryFilterClause): QueryAST.Query | undefined =>
  selection.type === 'select' || selection.type === 'filter'
    ? { ...selection, filter: { type: 'and', filters: [selection.filter, filter] } }
    : undefined;

export const findMapping = (
  filter: QueryAST.Filter,
  context: Context,
): Result.Result<Mount.TypeMapping, SourceAdapter.UnsupportedQueryError> =>
  onlyMapping(filterMappings(filter, context) ?? [], context);

export const onlyMapping = (
  [mapping, ...others]: readonly Mount.TypeMapping[],
  context: Context,
): Result.Result<Mount.TypeMapping, SourceAdapter.UnsupportedQueryError> => {
  if (!mapping) {
    return unsupported(`Query names no type of mount: ${context.mount.name}`);
  }
  if (others.length > 0) {
    const typenames = [mapping, ...others].map((candidate) => candidate.typename);
    return unsupported(`Query names several mapped types: ${typenames.join(', ')}`);
  }
  return Result.succeed(mapping);
};

/** Whether another column than its own can show at a field's path, as `Row` closes the gap a null leaves in an array. */
export const movesInArray = (mapping: Mount.TypeMapping, property: string): boolean => {
  const segments = property.split('.');
  return segments.some((segment, depth) => {
    if (!isIndex(segment)) {
      return false;
    }
    const array = segments.slice(0, depth).join('.');
    // With index 0 alone there is nothing to move.
    return mapping.fields.some(({ field }) => {
      const other = field.split('.');
      return isIndex(other[depth]) && Number(other[depth]) > 0 && other.slice(0, depth).join('.') === array;
    });
  });
};

const isIndex = (segment: string | undefined): boolean => segment !== undefined && /^\d+$/.test(segment);

export const refTarget = (field: RefMapping, context: Context) =>
  Mount.findRefTarget([context.mount, ...(context.mounts ?? [])], field.target);

/**
 * The milliseconds of the time an operand names; undefined when it names none.
 * With `isExact` also undefined for a time no row shows as this text, since ECHO compares the text for equality.
 */
export const toTime = (value: unknown, isExact: boolean): number | undefined => {
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(time)) {
    return undefined;
  }
  const isShown = () =>
    time >= Row.TIME_RANGE.min && time <= Row.TIME_RANGE.max && new Date(time).toISOString() === value;
  return !isExact || isShown() ? time : undefined;
};

/** The key of the row an encoded ref names in the form a row shows it; undefined when the field can show no such ref. */
export const refKeyOf = (field: RefMapping, value: unknown, context: Context): RowId.RowKey | undefined => {
  const row = isEncodedReference(value) ? rowOf(value['/'], context) : undefined;
  // Another mount's row can have the same key, but `Row` never shows a ref to it.
  const target = refTarget(field, context);
  // `Row` shows no ref to a row keyed by several columns.
  if (target?.mapping.id.columns.length !== 1) {
    return undefined;
  }
  return row && isRowOf(row, target.mount, target.mapping) ? row.key : undefined;
};

/** The row a ref names: with a space by its address alone, as the refs of a row are, and otherwise by its id. */
const rowOf = (uri: string, { mount, mounts = [], resolveId, spaceId }: Context): RowId.Decoded | undefined => {
  if (spaceId) {
    return RowId.decodeAddress([mount, ...mounts], spaceId, uri);
  }
  const eid = EID.tryParse(uri);
  return resolveId((eid && EID.getEntityId(eid)) ?? '');
};

/**
 * Whether a ref names, in a given space, an id that a row the field can show has too.
 * Without a `spaceId` whether the two are one row is unknown; with one, a row shows no ref by id.
 */
export const isQualifiedRef = (field: RefMapping, value: unknown, context: Context): boolean => {
  if (context.spaceId) {
    return false;
  }
  const eid = isEncodedReference(value) ? EID.tryParse(value['/']) : undefined;
  return eid !== undefined && !EID.isLocal(eid) && refKeyOf(field, value, context) !== undefined;
};

/** The keys of the rows of this mapping among `ids`; the ids of other tables match nothing here. */
export const keysOfIds = (ids: readonly string[], mapping: Mount.TypeMapping, context: Context): RowId.RowKey[] =>
  ids
    .map(context.resolveId)
    .filter((row) => row !== undefined)
    .filter((row) => isRowOf(row, context.mount, mapping))
    .map(({ key }) => key);
