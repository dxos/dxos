//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { Annotation, Entity } from '@dxos/echo';

import {
  FIRST_PARTY,
  type Key,
  type KeyOrigin,
  type MappedConflict,
  type MappedFacet,
  type MappedField,
  type Origin,
  conflictValue,
  creditOf,
  topField,
} from './mapping.ts';

export type { Origin } from './mapping.ts';

/** A value that a mount gave and the object does not use, since another gives the same field or facet before it. */
export type Conflict = {
  /** The name of the object's own field; absent for a facet. */
  field?: string;
  /** The facet id; absent for a field. */
  facet?: string;
  /** The value that is not used: that of the field, or the whole record of the facet. */
  value: unknown;
  origin: Origin;
};

/** Where each part of an object came from. What no mount gave was written in the graph itself. */
export type Provenance = {
  /** By the name of the object's own field. */
  fields: Record<string, Origin>;
  /** By facet id. */
  facets: Record<string, { origin: Origin; fields: Record<string, Origin> }>;
  keys: KeyOrigin[];
  conflicts: Conflict[];
};

const Column = Schema.Struct({
  mount: Schema.String,
  source: Schema.String,
  table: Schema.String,
  column: Schema.optional(Schema.String),
  writable: Schema.Boolean,
});
type Column = Schema.Schema.Type<typeof Column>;

const Recorded = Schema.Struct({
  fields: Schema.Record(Schema.String, Column),
  facets: Schema.Record(Schema.String, Schema.Struct({ origin: Column, fields: Schema.Record(Schema.String, Column) })),
  /** By `keyOf`. */
  keys: Schema.Record(Schema.String, Column),
  conflicts: Schema.Array(
    Schema.Struct({
      field: Schema.optional(Schema.String),
      facet: Schema.optional(Schema.String),
      value: Schema.Unknown,
      /** Absent for a value written in the graph. */
      origin: Schema.optional(Column),
    }),
  ),
});

/**
 * What the assembler notes of an object: the mount, table and column of each thing a mount gave, and the values that
 * were given and not used.
 */
export type Recorded = Schema.Schema.Type<typeof Recorded>;

/**
 * Where the record is kept: an instance annotation, so that it travels with the object and stays out of its schema.
 * It names only what mounts gave, so a field written later in the graph reads as first-party without a write here.
 */
export const RecordAnnotation = Annotation.make({ id: 'org.dxos.workspace.annotation.provenance', schema: Recorded });

const keyOf = ({ source, id }: Key): string => `${source} ${id}`;

const columnOf = (origin: Origin): Column | undefined => {
  if (origin.kind !== 'orm') {
    return undefined;
  }
  const { mount, source, table, column, writable } = origin;
  return { mount, source, table, ...(column !== undefined && { column }), writable };
};

const originOf = (column: Column | undefined, facet?: string): Origin =>
  column ? { kind: 'orm', ...column, ...(facet !== undefined && { facet }) } : FIRST_PARTY;

const fieldColumns = (fields: readonly MappedField[]): Record<string, Column> => {
  const columns: Record<string, Column> = {};
  for (const field of new Set(fields.map(({ path }) => topField(path)))) {
    const own = fields.filter(({ path }) => topField(path) === field);
    const column = columnOf(creditOf(own, FIRST_PARTY));
    if (column) {
      columns[field] = column;
    }
  }
  return columns;
};

/** The record of an object the assembler built, from the origins its mapped values carry. */
export const record = ({
  fields,
  facets,
  keys,
  conflicts,
}: {
  fields: readonly MappedField[];
  facets: readonly MappedFacet[];
  keys: readonly KeyOrigin[];
  conflicts: readonly MappedConflict[];
}): Recorded => ({
  fields: fieldColumns(fields),
  facets: Object.fromEntries(
    facets.flatMap((facet) => {
      const origin = columnOf(facet.origin);
      return origin ? [[facet.facet, { origin, fields: fieldColumns(facet.fields) }]] : [];
    }),
  ),
  keys: Object.fromEntries(
    keys.flatMap((key) => {
      const column = columnOf(key.origin);
      return column ? [[keyOf(key), column]] : [];
    }),
  ),
  conflicts: conflicts.map((conflict) => {
    const origin = columnOf(conflict.origin);
    return {
      ...(conflict.field !== undefined && { field: conflict.field }),
      ...(conflict.facet !== undefined && { facet: conflict.facet }),
      value: conflictValue(conflict),
      ...(origin && { origin }),
    };
  }),
});

/** What an object holds, by name alone. */
export type Present = {
  fields: readonly string[];
  /** The fields of each facet, by facet id. */
  facets: Readonly<Record<string, readonly string[]>>;
  keys: readonly Key[];
};

/** The origin of each thing that is present: the mount's column where the record names one, first-party otherwise. */
export const resolve = (recorded: Recorded | undefined, present: Present): Provenance => ({
  fields: Object.fromEntries(present.fields.map((field) => [field, originOf(recorded?.fields[field])])),
  facets: Object.fromEntries(
    Object.entries(present.facets).map(([facet, fields]) => {
      const noted = recorded?.facets[facet];
      return [
        facet,
        {
          origin: originOf(noted?.origin, facet),
          fields: Object.fromEntries(fields.map((field) => [field, originOf(noted?.fields[field], facet)])),
        },
      ];
    }),
  ),
  keys: present.keys.map(({ source, id }) => ({ source, id, origin: originOf(recorded?.keys[keyOf({ source, id })]) })),
  conflicts: (recorded?.conflicts ?? []).map(({ field, facet, value, origin }) => ({
    ...(field !== undefined && { field }),
    ...(facet !== undefined && { facet }),
    value,
    origin: originOf(origin, facet),
  })),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The names of the fields, facets and keys an object holds; the provenance record itself is no facet. */
export const present = (object: Entity.Unknown | Entity.Snapshot): Present => {
  const meta = Entity.getMeta(object);
  return {
    fields: Object.keys(object).filter((field) => field !== 'id' && Reflect.get(object, field) !== undefined),
    facets: Object.fromEntries(
      Object.entries(meta.annotations)
        .filter(([key]) => key !== RecordAnnotation.key)
        .map(([key, value]) => [key, isRecord(value) ? Object.keys(value) : []]),
    ),
    keys: meta.keys.map(({ source, id }) => ({ source, id })),
  };
};

/** Where each field, facet and key of the object came from, and what was given for them that is not used. */
export const of = (object: Entity.Unknown | Entity.Snapshot): Provenance =>
  resolve(Option.getOrUndefined(Annotation.get(object, RecordAnnotation)), present(object));
