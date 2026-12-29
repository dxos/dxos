//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

/** How a column's value is converted to and from an ECHO field. */
export const Codec = Schema.Literals([
  'string',
  'number',
  'boolean',
  'json',
  'unix-ms',
  'unix-s',
  'iso-date',
  'bytes',
  /** A JSON object of each word of a text to the positions it has there, read as the text. */
  'inverted-index',
]);
export type Codec = Schema.Schema.Type<typeof Codec>;

/** How a row's key becomes an ECHO object id, and back. */
export const IdStrategy = Schema.Struct({
  kind: Schema.Literals(['column', 'integer', 'hash']),
  columns: Schema.Array(Schema.String),
  /** A prefix the source puts before a key, such as the URL of its service. */
  strip: Schema.optional(Schema.String),
});
export type IdStrategy = Schema.Schema.Type<typeof IdStrategy>;

/** How a row's version is read. */
export const RowVersionStrategy = Schema.Union([
  Schema.Struct({ kind: Schema.Literal('column'), column: Schema.String }),
  Schema.Struct({ kind: Schema.Literal('system') }),
]);
export type RowVersionStrategy = Schema.Schema.Type<typeof RowVersionStrategy>;

/** The names a web API source gives a field in its request parameters. */
const requestParams = {
  filter: Schema.optional(Schema.String),
  search: Schema.optional(Schema.String),
  /** Finds the values with a word that starts with a word of the text; used for a text search in place of `search`. */
  prefix: Schema.optional(Schema.String),
  sort: Schema.optional(Schema.String),
};

/** How one ECHO field is read from, and written to, the row. */
export const FieldMapping = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal('column'),
    field: Schema.String,
    column: Schema.String,
    codec: Schema.optional(Codec),
    writable: Schema.optional(Schema.Boolean),
    /**
     * Read only with the whole row, which a query for a list leaves out; a source may read it always. Its field is
     * optional in the type, or no row of a list fits the type.
     */
    detail: Schema.optional(Schema.Boolean),
    ...requestParams,
  }),
  Schema.Struct({
    kind: Schema.Literal('concat'),
    field: Schema.String,
    columns: Schema.Array(Schema.String),
    separator: Schema.String,
    ...requestParams,
  }),
  Schema.Struct({
    kind: Schema.Literal('enum'),
    field: Schema.String,
    column: Schema.String,
    values: Schema.Array(Schema.String),
    writable: Schema.optional(Schema.Boolean),
    ...requestParams,
  }),
  Schema.Struct({
    kind: Schema.Literal('ref'),
    field: Schema.String,
    columns: Schema.Array(Schema.String),
    target: Schema.String,
    /** The column holds an array of keys, one ref for each. */
    many: Schema.optional(Schema.Boolean),
    writable: Schema.optional(Schema.Boolean),
    ...requestParams,
  }),
  Schema.Struct({
    kind: Schema.Literal('const'),
    field: Schema.String,
    value: Schema.Unknown,
  }),
]);
export type FieldMapping = Schema.Schema.Type<typeof FieldMapping>;

/** One foreign table as one ECHO type. */
/** The relations of one type from each row of a mapped type to the rows that a column of it names. */
export const RelationMapping = Schema.Struct({
  typename: Schema.String,
  version: Schema.String,
  /** The one column that holds the keys of the targets; `*` in its path reads every item of an array. */
  columns: Schema.Array(Schema.String),
  target: Schema.String,
  /** The request parameter that keeps the rows that name a target. */
  filter: Schema.optional(Schema.String),
});
export type RelationMapping = Schema.Schema.Type<typeof RelationMapping>;

/** The field a relation is read through, as a ref to many; no object has it. */
export const RELATION_FIELD = '__relation';

/** A relation as the ref of its source to its targets, which is how a source is asked for it. */
export const relationRef = ({ columns, target, filter }: RelationMapping): Extract<FieldMapping, { kind: 'ref' }> => ({
  kind: 'ref',
  field: RELATION_FIELD,
  columns,
  target,
  many: true,
  ...(filter !== undefined && { filter }),
});

export const TypeMapping = Schema.Struct({
  typename: Schema.String,
  version: Schema.String,
  table: Schema.String,
  id: IdStrategy,
  rowVersion: Schema.optional(RowVersionStrategy),
  writable: Schema.Boolean,
  fields: Schema.Array(FieldMapping),
  relations: Schema.optional(Schema.Array(RelationMapping)),
  /** The field that is to hold the unmapped columns, which `validate` refuses as nothing reads it yet. */
  extras: Schema.optional(Schema.String),
});
export type TypeMapping = Schema.Schema.Type<typeof TypeMapping>;

/** The mapping of one source into one space. */
export const Mount = Schema.Struct({
  /** The mount segment of a row's address, so it must not change. */
  name: Schema.String,
  label: Schema.optional(Schema.String),
  source: Schema.String,
  tag: Schema.Number,
  refetchSeconds: Schema.optional(Schema.Number),
  types: Schema.Array(TypeMapping),
});
export type Mount = Schema.Schema.Type<typeof Mount>;

/** The tables and columns a source holds. */
export const Catalog = Schema.Struct({
  tables: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      columns: Schema.Array(Schema.Struct({ name: Schema.String, type: Schema.String, primaryKey: Schema.Boolean })),
    }),
  ),
});
export type Catalog = Schema.Schema.Type<typeof Catalog>;

/** One problem with a mount; `path` is the `.`-separated location in the mount. */
export const Issue = Schema.Struct({
  severity: Schema.Literals(['error', 'warning']),
  path: Schema.String,
  message: Schema.String,
});
export type Issue = Schema.Schema.Type<typeof Issue>;

const MAX_TAG = 0xffff;

const NAME_REGEXP = /^[A-Za-z0-9._~-]+$/;

/** The highest array index a field path may name, since an array is as long as its highest index. */
export const MAX_ARRAY_INDEX = 1_000;

/** Path segments that lead from an object to the prototype it shares with others. */
export const PROTOTYPE_SEGMENTS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** The properties `Row` sets itself, which give the object its identity. */
const RESERVED_FIELDS: ReadonlySet<string> = new Set(['id', '@type', '@meta', RELATION_FIELD]);

export type ValidateOptions = {
  /** The types that every mount of the space maps, so that a ref to another mount resolves. */
  typenames?: readonly string[];
};

/** Checks a mount on its own and against its source's catalog, collecting every issue. */
export const validate = (mount: Mount, catalog: Catalog, options: ValidateOptions = {}): Issue[] =>
  collectIssues(mount, catalog, options);

/** The part of `validate` that needs no catalog, for a source that has none, such as a web API. */
export const validateStructure = (mount: Mount, options: ValidateOptions = {}): Issue[] =>
  collectIssues(mount, undefined, options);

/** The issues the mounts of one space have with each other, on top of those each has on its own. */
export const validateSet = (mounts: readonly Mount[]): Issue[] =>
  mounts.flatMap(({ name }, index): Issue[] =>
    // An address names a mount by its name alone.
    mounts.findIndex((other) => other.name === name) < index
      ? [{ severity: 'error', path: `${index}.name`, message: `Name is used by two mounts: ${name}` }]
      : [],
  );

/** Without a catalog, whether the tables and columns exist is not checked. */
const collectIssues = (mount: Mount, catalog: Catalog | undefined, options: ValidateOptions): Issue[] => {
  const issues: Issue[] = [];
  const error = (path: string, message: string) => issues.push({ severity: 'error', path, message });
  const typenames = new Set([...mount.types.map((type) => type.typename), ...(options.typenames ?? [])]);

  if (!NAME_REGEXP.test(mount.name)) {
    error('name', 'Name must be one or more letters, digits or -._~');
  }
  if (!Number.isInteger(mount.tag) || mount.tag < 0 || mount.tag > MAX_TAG) {
    error('tag', `Tag must be an integer from 0 to ${MAX_TAG}`);
  }

  mount.types.forEach((type, typeIndex) => {
    const typePath = `types.${typeIndex}`;
    // A query reads only the first table of a type.
    if (mount.types.findIndex(({ typename }) => typename === type.typename) < typeIndex) {
      error(`${typePath}.typename`, `Type is mapped twice: ${type.typename}`);
    } else if (mount.types.findIndex(({ table }) => table === type.table) < typeIndex) {
      // An id names its row by table, so it could not tell the two types apart.
      error(`${typePath}.table`, `Table is mapped twice: ${type.table}`);
    }
    if (type.extras !== undefined) {
      error(`${typePath}.extras`, 'Unmapped columns are not supported');
    }
    const table = catalog?.tables.find((candidate) => candidate.name === type.table);
    if (catalog && !table) {
      error(`${typePath}.table`, `Table not in source: ${type.table}`);
    }

    // A missing table is reported once rather than once per column.
    const columns = table && new Set(table.columns.map((column) => column.name));
    const checkColumn = (path: string, column: string) => {
      if (columns && !columns.has(column)) {
        error(path, `Column not in source: ${type.table}.${column}`);
      }
    };
    const checkColumns = (path: string, names: readonly string[]) =>
      names.forEach((column, index) => checkColumn(`${path}.${index}`, column));

    checkColumns(`${typePath}.id.columns`, type.id.columns);
    // Surplus columns would be dropped, and none would leave nothing to tell rows apart.
    if (type.id.kind === 'hash') {
      if (type.id.columns.length === 0) {
        error(`${typePath}.id.columns`, 'A hash id needs at least one column');
      }
    } else if (type.id.columns.length !== 1) {
      const article = type.id.kind === 'integer' ? 'An' : 'A';
      error(`${typePath}.id.columns`, `${article} ${type.id.kind} id needs exactly one column`);
    }
    if (type.rowVersion?.kind === 'column') {
      checkColumn(`${typePath}.rowVersion.column`, type.rowVersion.column);
    }
    if (type.writable && !type.rowVersion) {
      error(`${typePath}.rowVersion`, 'A writable type needs a rowVersion');
    }

    const fields = new Set<string>();
    type.fields.forEach((mapping, fieldIndex) => {
      const fieldPath = `${typePath}.fields.${fieldIndex}`;
      if (fields.has(mapping.field)) {
        error(`${fieldPath}.field`, `Field is mapped twice: ${mapping.field}`);
      }
      fields.add(mapping.field);
      const [head, ...rest] = mapping.field.split('.');
      if ([head, ...rest].some((segment) => PROTOTYPE_SEGMENTS.has(segment))) {
        error(`${fieldPath}.field`, `Field path is not allowed: ${mapping.field}`);
      }
      if (RESERVED_FIELDS.has(head)) {
        error(`${fieldPath}.field`, `Field is reserved: ${mapping.field}`);
      }
      if (rest.some((segment) => /^\d+$/.test(segment) && Number(segment) > MAX_ARRAY_INDEX)) {
        error(`${fieldPath}.field`, `Array index is over ${MAX_ARRAY_INDEX}: ${mapping.field}`);
      }

      switch (mapping.kind) {
        case 'column':
        case 'enum':
          checkColumn(`${fieldPath}.column`, mapping.column);
          break;
        case 'concat':
          checkColumns(`${fieldPath}.columns`, mapping.columns);
          if (mapping.columns.length === 0) {
            error(`${fieldPath}.columns`, 'A concat needs at least one column');
          }
          break;
        case 'ref':
          checkColumns(`${fieldPath}.columns`, mapping.columns);
          if (mapping.columns.length !== 1) {
            error(`${fieldPath}.columns`, 'A ref takes exactly one column');
          }
          if (!typenames.has(mapping.target)) {
            error(`${fieldPath}.target`, `Type is not mapped: ${mapping.target}`);
          }
          if ((findType(mount, mapping.target)?.id.columns.length ?? 0) > 1) {
            error(`${fieldPath}.target`, `A ref needs a target with a one-column id: ${mapping.target}`);
          }
          break;
      }
    });

    type.relations?.forEach((relation, relationIndex) => {
      const relationPath = `${typePath}.relations.${relationIndex}`;
      const isTwice = mount.types
        .slice(0, typeIndex + 1)
        .flatMap(({ relations = [] }, index) => (index < typeIndex ? relations : relations.slice(0, relationIndex)))
        .some(({ typename }) => typename === relation.typename);
      if (isTwice) {
        // The id of a relation names its type and its ends, so it could not tell the two mappings apart.
        error(`${relationPath}.typename`, `Relation is mapped twice: ${relation.typename}`);
      }
      checkColumns(`${relationPath}.columns`, relation.columns);
      if (relation.columns.length !== 1) {
        error(`${relationPath}.columns`, 'A relation takes exactly one column');
      }
      if (!typenames.has(relation.target)) {
        error(`${relationPath}.target`, `Type is not mapped: ${relation.target}`);
      }
      if ((findType(mount, relation.target)?.id.columns.length ?? 0) > 1 || type.id.columns.length > 1) {
        error(`${relationPath}.target`, `A relation needs ends with a one-column id: ${relation.typename}`);
      }
    });
  });

  return issues;
};

/** The issues a mount has with a source that takes no writes, on top of those of `validate` or `validateStructure`. */
export const validateReadOnly = (mount: Mount): Issue[] => {
  const issues: Issue[] = [];
  const error = (path: string, message: string) => issues.push({ severity: 'error', path, message });

  mount.types.forEach((type, typeIndex) => {
    const typePath = `types.${typeIndex}`;
    if (type.writable) {
      error(`${typePath}.writable`, 'A read-only source takes no writable type');
    }
    if (type.rowVersion) {
      error(`${typePath}.rowVersion`, 'A read-only source takes no rowVersion');
    }
    type.fields.forEach((mapping, fieldIndex) => {
      if ('writable' in mapping && mapping.writable) {
        error(`${typePath}.fields.${fieldIndex}.writable`, 'A read-only source takes no writable field');
      }
    });
  });

  return issues;
};

/** The mapping of `typename` in this mount. */
export const findType = (mount: Mount, typename: string): TypeMapping | undefined =>
  mount.types.find((type) => type.typename === typename);

/** The type a ref to `typename` points at: that of the first of `mounts` to map it. */
export const findRefTarget = (
  mounts: readonly Mount[],
  typename: string,
): { mount: Mount; mapping: TypeMapping } | undefined => {
  for (const mount of mounts) {
    const mapping = findType(mount, typename);
    if (mapping) {
      return { mount, mapping };
    }
  }
  return undefined;
};
