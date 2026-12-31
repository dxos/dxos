//
// Copyright 2026 DXOS.org
//

// The mapping of a source's tables onto a graph of objects with facets: local types that mirror `Mount` of
// @dxos/echo-orm and add foreign keys and facets to it, and the pure steps that turn rows into objects.
// Nothing here knows ECHO; `company.ts` writes what these steps return.

//
// Mapping.
//

/** A row as a source returns it. */
export type Row = Readonly<Record<string, string | number | boolean | null>>;

/** A foreign key a row carries: the id is the row's values of the columns, joined by `/`. */
export type KeyMapping = {
  /** The system that issued the id, as a forward domain such as `github.com`. */
  source: string;
  columns: readonly string[];
};

/** Puts the value into the named facet of the row's own object rather than onto the object. */
type ToFacet = { facet?: string };

/** How one field is read from the row; a field is a `.`-separated path, where a number indexes a list. */
export type FieldMapping =
  | ({ kind: 'column'; field: string; column: string; codec?: 'unix-s'; writable?: boolean } & ToFacet)
  | ({ kind: 'const'; field: string; value: string | number | boolean } & ToFacet)
  /** The column's value looked up in a table of the field's values. */
  | ({ kind: 'enum'; field: string; column: string; values: Readonly<Record<string, string>> } & ToFacet)
  /** A text with each `{column}` replaced by the row's value. */
  | ({ kind: 'template'; field: string; template: string } & ToFacet)
  /** A ref to the object of the target type that carries the key `{ source, id }`, whichever mount it came from. */
  | { kind: 'ref'; field: string; columns: readonly string[]; target: string; source: string; optional?: boolean };

/** A relation from the row's object to the object of the target type that carries the key. */
export type RelationMapping = {
  typename: string;
  columns: readonly string[];
  target: string;
  source: string;
};

/** One table as one type: each row is an object, or part of one that another row with a shared key began. */
export type TypeMapping = {
  typename: string;
  table: string;
  /** The keys the row carries: its own, and those it knows of other systems. */
  keys: readonly KeyMapping[];
  /** The source resource that governs the row, as a template over its columns. */
  resource: string;
  /** Whether the source takes writes to the table; a column may say otherwise. */
  writable: boolean;
  fields: readonly FieldMapping[];
  /** The resource that governs a facet split out of the row, by facet id; the row's own when absent. */
  facetResources?: Readonly<Record<string, string>>;
  relations?: readonly RelationMapping[];
};

/** One table whose rows are a facet of an object of another type; a row mints no object if one carries its key. */
export type FacetMapping = {
  facet: string;
  /** The typename of the objects the facet belongs to. */
  of: string;
  table: string;
  keys: readonly KeyMapping[];
  resource: string;
  writable: boolean;
  fields: readonly FieldMapping[];
  /** Fields of the object itself that the row fills where no type mapping's row has. */
  fallback?: readonly FieldMapping[];
};

/** The mapping of one source. It names its own tables and columns alone, never those of another mount. */
export type Mount = {
  name: string;
  label: string;
  /** The key source of the system's own ids. */
  source: string;
  icon: string;
  /** The id of the credential the gateway calls the system with. */
  credential: string;
  types: readonly TypeMapping[];
  facets?: readonly FacetMapping[];
};

/** A mount with the rows of its tables. */
export type MountSource = {
  mount: Mount;
  tables: Readonly<Record<string, readonly Row[]>>;
};

//
// What rows become.
//

/** Where a value came from: written in the graph itself, or read through a mount from a column of a table. */
export type Origin =
  | { kind: 'first-party' }
  | {
      kind: 'orm';
      mount: string;
      /** The mount's key source. */
      source: string;
      table: string;
      /** The columns that were read, joined by `, `; absent for a constant and for a facet as a whole. */
      column?: string;
      facet?: string;
      writable: boolean;
    };

export const FIRST_PARTY: Origin = { kind: 'first-party' };

export type Key = { source: string; id: string };

export type KeyOrigin = Key & { origin: Origin };

/** The object a ref or a relation points at, by its key. */
export type RefTarget = Key & { typename: string };

export type MappedField = {
  path: string;
  value: unknown;
  /** Set in place of a value: the object to refer to. */
  ref?: RefTarget;
  /** An object whose ref cannot be resolved is left out, unless the ref is optional. */
  optional?: boolean;
  origin: Origin;
};

export type MappedFacet = {
  facet: string;
  /** The resource that governs the facet; none for one written in the graph. */
  resource?: string;
  origin: Origin;
  fields: MappedField[];
};

export type MappedRelation = { typename: string; target: RefTarget };

/** What one row, or one write made in the graph, gives to an object. */
export type Part = {
  typename: string;
  /** A row of a type mapping, a row of a facet mapping, or a write made in the graph. */
  kind: 'type' | 'facet' | 'native';
  origin: Origin;
  /** The resource that governs the part's keys, fields and relations; none for a write made in the graph. */
  resource?: string;
  keys: KeyOrigin[];
  /** Fields of the object itself; those of a facet row fill in only where no other part has. */
  fields: MappedField[];
  facets: MappedFacet[];
  relations: MappedRelation[];
};

/** The parts that share keys, which make one object. */
export type Assembled = {
  typename: string;
  parts: Part[];
};

const render = (template: string, row: Row): string | undefined => {
  let complete = true;
  const text = template.replace(/\{(\w+)\}/g, (_, column: string) => {
    const value = row[column];
    complete &&= value !== null && value !== undefined;
    return String(value);
  });
  return complete ? text : undefined;
};

const columnsOf = (template: string): string[] => [...template.matchAll(/\{(\w+)\}/g)].map(([, column]) => column);

const keyId = (columns: readonly string[], row: Row): string | undefined => {
  const values = columns.map((column) => row[column]);
  return values.some((value) => value === null || value === undefined) ? undefined : values.join('/');
};

type Table = { mount: Mount; table: string; writable: boolean };

const originOf = ({ mount, table, writable }: Table, column?: string, facet?: string): Origin => ({
  kind: 'orm',
  mount: mount.name,
  source: mount.source,
  table,
  ...(column !== undefined && { column }),
  ...(facet !== undefined && { facet }),
  writable,
});

const mapKeys = (table: Table, keys: readonly KeyMapping[], row: Row): KeyOrigin[] =>
  keys.flatMap(({ source, columns }): KeyOrigin[] => {
    const id = keyId(columns, row);
    return id === undefined ? [] : [{ source, id, origin: originOf(table, columns.join(', ')) }];
  });

/** The value of one field mapping for a row; nothing when a column it reads is null. */
const mapField = (table: Table, mapping: FieldMapping, row: Row, facet?: string): MappedField[] => {
  const field = (value: unknown, column?: string, writable = table.writable): MappedField[] =>
    value === undefined || value === null
      ? []
      : [{ path: mapping.field, value, origin: originOf({ ...table, writable }, column, facet) }];
  switch (mapping.kind) {
    case 'column': {
      const value = row[mapping.column];
      const decoded =
        mapping.codec === 'unix-s' && value !== null ? new Date(Number(value) * 1000).toISOString() : value;
      return field(decoded, mapping.column, mapping.writable ?? table.writable);
    }
    case 'const':
      return field(mapping.value, undefined, false);
    case 'enum':
      return field(mapping.values[String(row[mapping.column])], mapping.column, false);
    case 'template':
      return field(render(mapping.template, row), columnsOf(mapping.template).join(', '), false);
    case 'ref': {
      const id = keyId(mapping.columns, row);
      return id === undefined
        ? []
        : [
            {
              path: mapping.field,
              value: undefined,
              ref: { typename: mapping.target, source: mapping.source, id },
              ...(mapping.optional && { optional: true }),
              origin: originOf(table, mapping.columns.join(', ')),
            },
          ];
    }
  }
};

const facetOf = (mapping: FieldMapping): string | undefined => (mapping.kind === 'ref' ? undefined : mapping.facet);

/** One row of a type mapping: its keys, the fields of the object, and those the mapping sends to a facet. */
export const mapTypeRow = (mount: Mount, mapping: TypeMapping, row: Row): Part => {
  const table = { mount, table: mapping.table, writable: mapping.writable };
  const resource = render(mapping.resource, row);
  const facetIds = [...new Set(mapping.fields.flatMap((field) => facetOf(field) ?? []))];
  return {
    typename: mapping.typename,
    kind: 'type',
    origin: originOf(table),
    ...(resource !== undefined && { resource }),
    keys: mapKeys(table, mapping.keys, row),
    fields: mapping.fields
      .filter((field) => facetOf(field) === undefined)
      .flatMap((field) => mapField(table, field, row)),
    facets: facetIds.flatMap((facet): MappedFacet[] => {
      const fields = mapping.fields
        .filter((field) => facetOf(field) === facet)
        .flatMap((field) => mapField(table, field, row, facet));
      const governed = render(mapping.facetResources?.[facet] ?? mapping.resource, row);
      return fields.length === 0
        ? []
        : [
            {
              facet,
              ...(governed !== undefined && { resource: governed }),
              origin: originOf(table, undefined, facet),
              fields,
            },
          ];
    }),
    relations: (mapping.relations ?? []).flatMap(({ typename, columns, target, source }): MappedRelation[] => {
      const id = keyId(columns, row);
      return id === undefined ? [] : [{ typename, target: { typename: target, source, id } }];
    }),
  };
};

/** One row of a facet mapping: its keys, the facet, and the fields it may fill on an object that has none. */
export const mapFacetRow = (mount: Mount, mapping: FacetMapping, row: Row): Part => {
  const table = { mount, table: mapping.table, writable: mapping.writable };
  const resource = render(mapping.resource, row);
  const governed = resource !== undefined && { resource };
  return {
    typename: mapping.of,
    kind: 'facet',
    origin: originOf(table),
    ...governed,
    keys: mapKeys(table, mapping.keys, row),
    fields: (mapping.fallback ?? []).flatMap((field) => mapField(table, field, row)),
    facets: [
      {
        facet: mapping.facet,
        ...governed,
        origin: originOf(table, undefined, mapping.facet),
        fields: mapping.fields.flatMap((field) => mapField(table, field, row, mapping.facet)),
      },
    ],
    relations: [],
  };
};

//
// Matching.
//

/**
 * Groups the entries whose key sets intersect, for the same typename, however long the chain between them: the same
 * `{ source, id }` on entries of two types joins nothing. Returns the groups as indexes, in order of first entry.
 */
export const matchKeys = (entries: readonly { typename: string; keys: readonly Key[] }[]): number[][] => {
  const parent = entries.map((_, index) => index);
  const find = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  const holders = new Map<string, number>();
  entries.forEach(({ typename, keys }, index) => {
    for (const { source, id } of keys) {
      const key = JSON.stringify([typename, source, id]);
      const holder = holders.get(key);
      if (holder === undefined) {
        holders.set(key, index);
      } else {
        // The later root joins the earlier, so a group is named by its first entry.
        const [low, high] = [find(holder), find(index)].sort((left, right) => left - right);
        parent[high] = low;
      }
    }
  });
  const groups = new Map<number, number[]>();
  entries.forEach((_, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) ?? []), index]);
  });
  return [...groups.values()];
};

/** Every row of every mount as a part, then the parts that share keys as one object each. */
export const assemble = (sources: readonly MountSource[], native: readonly Part[] = []): Assembled[] => {
  const parts = [
    ...sources.flatMap(({ mount, tables }) => [
      ...mount.types.flatMap((mapping) => (tables[mapping.table] ?? []).map((row) => mapTypeRow(mount, mapping, row))),
      ...(mount.facets ?? []).flatMap((mapping) =>
        (tables[mapping.table] ?? []).map((row) => mapFacetRow(mount, mapping, row)),
      ),
    ]),
    ...native,
  ];
  return matchKeys(parts).map((group) => ({
    typename: parts[group[0]].typename,
    parts: group.map((index) => parts[index]),
  }));
};

//
// Projection: what one reader gets of an object.
//

/** What a reader may read; a facet is asked for apart from the part that carries it. */
export type Access = {
  part: (part: Part) => boolean;
  facet: (part: Part, facet: MappedFacet) => boolean;
};

export const EVERYTHING: Access = { part: () => true, facet: () => true };

/** An object as one reader gets it. */
export type Projected = {
  typename: string;
  keys: KeyOrigin[];
  fields: MappedField[];
  facets: MappedFacet[];
  relations: MappedRelation[];
  /** The facets the object has that the reader may not read. */
  withheld: string[];
};

const topField = (path: string): string => path.split('.')[0];

/** The parts of a type's own rows come first, then writes made in the graph, then what facet rows fill in. */
const PRECEDENCE: Readonly<Record<Part['kind'], number>> = { type: 0, native: 1, facet: 2 };

/**
 * Merges the parts the reader may read. A field belongs to the first part that has it, whole, in order of precedence
 * and then of mount; a facet likewise. Undefined when the reader may read nothing of the object.
 */
export const project = ({ typename, parts }: Assembled, access: Access = EVERYTHING): Projected | undefined => {
  const readable = parts
    .filter((part) => access.part(part))
    .sort((left, right) => PRECEDENCE[left.kind] - PRECEDENCE[right.kind]);
  const facets = new Map<string, MappedFacet>();
  const withheld = new Set<string>();
  for (const part of parts) {
    for (const facet of part.facets) {
      if (!access.facet(part, facet)) {
        withheld.add(facet.facet);
      } else if (!facets.has(facet.facet)) {
        facets.set(facet.facet, facet);
      }
    }
  }
  if (readable.length === 0 && facets.size === 0) {
    return undefined;
  }

  const owners = new Map<string, Part>();
  const keys = new Map<string, KeyOrigin>();
  for (const part of readable) {
    for (const { path } of part.fields) {
      const field = topField(path);
      if (!owners.has(field)) {
        owners.set(field, part);
      }
    }
    for (const key of part.keys) {
      const id = JSON.stringify([key.source, key.id]);
      if (!keys.has(id)) {
        keys.set(id, key);
      }
    }
  }
  return {
    typename,
    keys: [...keys.values()],
    fields: readable.flatMap((part) => part.fields.filter(({ path }) => owners.get(topField(path)) === part)),
    facets: [...facets.values()],
    relations: readable.flatMap((part) => part.relations),
    withheld: [...withheld].filter((facet) => !facets.has(facet)),
  };
};

/** A projected object with its refs and relations as indexes into the list it is in. */
export type Linked = Omit<Projected, 'fields' | 'relations'> & {
  fields: (MappedField & { target?: number })[];
  relations: { typename: string; target: number }[];
};

/**
 * Resolves each ref and relation to the object of the target type that carries its key. An optional ref to nothing is
 * dropped, as is a relation to nothing; an object with any other ref to nothing is left out, and so are those whose
 * refs then point at it. The entry of an object that is left out is undefined, so that indexes stay those of the input.
 */
export const link = (objects: readonly (Projected | undefined)[]): (Linked | undefined)[] => {
  const holders = new Map<string, number>();
  objects.forEach((object, index) => {
    for (const { source, id } of object?.keys ?? []) {
      holders.set(JSON.stringify([object?.typename, source, id]), index);
    }
  });
  const targetOf = ({ typename, source, id }: RefTarget) => holders.get(JSON.stringify([typename, source, id]));
  const dropped = new Set<number>(objects.flatMap((object, index) => (object ? [] : [index])));
  const isMissing = (target: number | undefined) => target === undefined || dropped.has(target);
  for (let changed = true; changed;) {
    changed = false;
    objects.forEach((object, index) => {
      const broken = object?.fields.some(({ ref, optional }) => ref && !optional && isMissing(targetOf(ref)));
      if (broken && !dropped.has(index)) {
        dropped.add(index);
        changed = true;
      }
    });
  }
  return objects.map((object, index): Linked | undefined => {
    if (!object || dropped.has(index)) {
      return undefined;
    }
    return {
      ...object,
      fields: object.fields.flatMap((field) => {
        const target = field.ref && targetOf(field.ref);
        return !field.ref ? [field] : target === undefined || dropped.has(target) ? [] : [{ ...field, target }];
      }),
      relations: object.relations.flatMap(({ typename, target }) => {
        const index = targetOf(target);
        return index === undefined || dropped.has(index) ? [] : [{ typename, target: index }];
      }),
    };
  });
};

/** Writes `value` at a `.`-separated path, where a numeric segment indexes a list. */
export const setPath = (target: Record<string, unknown>, path: string, value: unknown): void => {
  const assign = (node: unknown, [head, ...rest]: readonly string[]): unknown => {
    if (head === undefined) {
      return value;
    }
    if (/^\d+$/.test(head)) {
      const list: unknown[] = Array.isArray(node) ? node : [];
      list[Number(head)] = assign(list[Number(head)], rest);
      return list;
    }
    const record: Record<string, unknown> = isRecord(node) ? node : {};
    record[head] = assign(record[head], rest);
    return record;
  };
  const [head, ...rest] = path.split('.');
  target[head] = assign(target[head], rest);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The fields as the properties of an object, with `ref` called for each field that is one. */
export const toProps = (
  fields: readonly (MappedField & { target?: number })[],
  ref: (target: number) => unknown,
): Record<string, unknown> => {
  const props: Record<string, unknown> = {};
  for (const { path, value, target } of fields) {
    setPath(props, path, target === undefined ? value : ref(target));
  }
  return props;
};
