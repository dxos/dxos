//
// Copyright 2026 DXOS.org
//

import * as Predicate from 'effect/Predicate';

import * as Mount from '../Mount.ts';
import * as Row from '../Row.ts';

/** The path segment that stands for every element of an array. */
const EACH = '*';

/**
 * The first segment of every path the mapping reads, id columns first, each once; the paths of `detail` fields only
 * when `detail` is set, or for a field in `kept`.
 */
export const selectOf = (
  mapping: Mount.TypeMapping,
  detail = false,
  kept: ReadonlySet<string> = new Set(),
): string[] => [
  ...new Set(
    pathsOf({
      ...mapping,
      fields: mapping.fields.filter(
        (field) => detail || kept.has(field.field) || !(field.kind === 'column' && field.detail),
      ),
    }).map((path) => path.split('.')[0]),
  ),
];

/** A service's record as a row: one entry for each path the mapping reads, `null` where the record has no value. */
export const toRow = (mapping: Mount.TypeMapping, record: Record<string, unknown>): Row.SqlRow => {
  // Only a ref to many rows can hold what `*` yields.
  const manyPaths = new Set(
    mapping.fields.flatMap((field) => (field.kind === 'ref' && field.many ? field.columns : [])),
  );
  // `fromEntries` defines own properties, so a path named `__proto__` cannot replace the row's prototype.
  return Object.fromEntries(pathsOf(mapping).map((path) => [path, readPath(record, path, manyPaths.has(path))]));
};

const pathsOf = (mapping: Mount.TypeMapping): string[] => [
  ...mapping.id.columns,
  ...mapping.fields.flatMap(fieldPaths),
  ...(mapping.rowVersion?.kind === 'column' ? [mapping.rowVersion.column] : []),
];

const fieldPaths = (field: Mount.FieldMapping): readonly string[] => {
  switch (field.kind) {
    case 'column':
    case 'enum':
      return [field.column];
    case 'concat':
    case 'ref':
      return field.columns;
    case 'const':
      return [];
  }
};

const readPath = (record: Record<string, unknown>, path: string, many: boolean): unknown => {
  const segments = path.split('.');
  const each = segments.indexOf(EACH);
  if (each === -1) {
    return readSegments(record, segments);
  }
  if (!many || segments.lastIndexOf(EACH) !== each) {
    return null;
  }
  const items = readSegments(record, segments.slice(0, each));
  if (!Array.isArray(items)) {
    return null;
  }
  const rest = segments.slice(each + 1);
  return items.map((item) => readSegments(item, rest)).filter((value) => value !== null);
};

/** The value at `segments` below `node`, or `null` where there is none. */
const readSegments = (node: unknown, segments: readonly string[]): unknown => {
  const [head, ...rest] = segments;
  if (head === undefined) {
    return node ?? null;
  }
  return Mount.PROTOTYPE_SEGMENTS.has(head) ? null : readSegments(readSegment(node, head), rest);
};

const readSegment = (node: unknown, segment: string): unknown => {
  if (Array.isArray(node)) {
    return /^\d+$/.test(segment) ? node[Number(segment)] : undefined;
  }
  return Predicate.isObject(node) ? Row.getOwn(node, segment) : undefined;
};
