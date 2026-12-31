//
// Copyright 2026 DXOS.org
//

// The mapping of a source's tables onto a graph of objects with facets: local types that mirror `Mount` of
// @dxos/echo-orm and add foreign keys and facets to it, and the pure steps that turn rows into objects.
// Nothing here knows ECHO; `seed.ts` writes what these steps return.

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
  /**
   * The resource that governs who sees the key, where that is not the row's own, as a template over the columns. The key
   * finds its object whoever reads.
   */
  resource?: string;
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

/**
 * One table whose rows are a facet of an object of another type. A row whose keys no object carries makes one that has
 * the facet and no field of its own.
 */
export type FacetMapping = {
  facet: string;
  /** The typename of the objects the facet belongs to. */
  of: string;
  table: string;
  keys: readonly KeyMapping[];
  resource: string;
  writable: boolean;
  fields: readonly FieldMapping[];
};

/** The mapping of one source. It names its own tables and columns alone, never those of another mount. */
export type Mount = {
  name: string;
  label: string;
  /** The place of the mount among the others: of two that give a field, the one of the lower tag is used. */
  tag: number;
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

export type KeyOrigin = Key & {
  origin: Origin;
  /** The resource that governs the key; that of its part when absent. */
  resource?: string;
};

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
  /** The tag of the part's mount; none for a write made in the graph. */
  tag?: number;
  /** The resource that governs the part's keys, fields and relations; none for a write made in the graph. */
  resource?: string;
  keys: KeyOrigin[];
  /** Fields of the object itself, which a facet row has none of. */
  fields: MappedField[];
  facets: MappedFacet[];
  relations: MappedRelation[];
};

/** The parts that share keys, which make one object. */
export type Assembled = {
  typename: string;
  /** In order of precedence: where two give the same field or facet, the object has that of the first. */
  parts: Part[];
};

/** What a part gives that the object does not use, since an earlier part gives the same field or facet. */
export type MappedConflict = {
  /** The object's own field, where that is what is given twice. */
  field?: string;
  /** The facet id, where that is what is given twice. */
  facet?: string;
  origin: Origin;
  /** The value that is not used, as the paths and values it was mapped to. */
  fields: MappedField[];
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
  keys.flatMap(({ source, columns, resource }): KeyOrigin[] => {
    const id = keyId(columns, row);
    const governed = resource === undefined ? undefined : render(resource, row);
    return id === undefined
      ? []
      : [
          {
            source,
            id,
            origin: originOf(table, columns.join(', ')),
            ...(governed !== undefined && { resource: governed }),
          },
        ];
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
    tag: mount.tag,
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

/** One row of a facet mapping: its keys and the facet. */
export const mapFacetRow = (mount: Mount, mapping: FacetMapping, row: Row): Part => {
  const table = { mount, table: mapping.table, writable: mapping.writable };
  const resource = render(mapping.resource, row);
  const governed = resource !== undefined && { resource };
  return {
    typename: mapping.of,
    kind: 'facet',
    origin: originOf(table),
    tag: mount.tag,
    ...governed,
    keys: mapKeys(table, mapping.keys, row),
    fields: [],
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

/** The parts of one mount: its types' own rows come before its facet rows, and writes made in the graph after both. */
const PRECEDENCE: Readonly<Record<Part['kind'], number>> = { type: 0, facet: 1, native: 2 };

/** Compared by code unit, so that the order is the same in every locale. */
const compareIds = (left: readonly Key[], right: readonly Key[]): number => {
  const index = left.findIndex(({ id }, index) => id !== right[index]?.id);
  if (index === -1) {
    return left.length - right.length;
  }
  return right[index] === undefined ? 1 : left[index].id < right[index].id ? -1 : 1;
};

/** Whether a row gives its object keys and nothing that is shown. */
const isBare = ({ kind, fields, facets }: Part): boolean =>
  kind === 'type' && fields.length === 0 && facets.length === 0;

/**
 * By the tag of the mount, then the kind of part, then the ids of the row's keys. Rows of keys alone come last, so that
 * a link added between systems leaves the id of an object as it was.
 */
const compareParts = (left: Part, right: Part): number =>
  Number(isBare(left)) - Number(isBare(right)) ||
  // Two infinities differ by NaN, which leaves the kind to decide.
  (left.tag ?? Infinity) - (right.tag ?? Infinity) ||
  PRECEDENCE[left.kind] - PRECEDENCE[right.kind] ||
  compareIds(left.keys, right.keys);

/**
 * The key an object's id is made from: the first of its first part that has one; none for an object with no key. Everyone
 * sees the id, so a key that a resource of its own governs, such as an address, is taken only where there is no other.
 */
export const firstKey = ({ parts }: Assembled): Key | undefined => {
  const keys = parts.flatMap((part) => part.keys);
  const key = keys.find(({ resource }) => resource === undefined) ?? keys[0];
  return key && { source: key.source, id: key.id };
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
    parts: group.map((index) => parts[index]).sort(compareParts),
  }));
};

//
// Projection: what one reader gets of an object.
//

/** What a reader may read; a facet is asked for apart from the part that carries it. */
export type Access = {
  part: (part: Part) => boolean;
  facet: (part: Part, facet: MappedFacet) => boolean;
  /** Asked of a key that a resource of its own governs, and of no other; such a key is hidden where this is absent. */
  key?: (part: Part, key: KeyOrigin) => boolean;
};

export const EVERYTHING: Access = { part: () => true, facet: () => true, key: () => true };

/** An object as one reader gets it. */
export type Projected = {
  typename: string;
  keys: KeyOrigin[];
  fields: MappedField[];
  facets: MappedFacet[];
  relations: MappedRelation[];
  /** The facets the object has that the reader may not read. */
  withheld: string[];
  /** What other parts gave for a field or facet the object has from an earlier one, as far as the reader may read it. */
  conflicts: MappedConflict[];
};

/** The object's own field that a path leads into. */
export const topField = (path: string): string => path.split('.')[0];

/** The origin a value of several paths is credited to: the first that read a column, since a constant names none. */
export const creditOf = (fields: readonly MappedField[], fallback: Origin): Origin =>
  fields.find(({ origin }) => origin.kind === 'orm' && origin.column)?.origin ?? fields[0]?.origin ?? fallback;

/** Whether two values are the same, whatever the order of their paths; `resolve` tells what a ref leads to. */
const isSameValue = (
  left: readonly MappedField[],
  right: readonly MappedField[],
  resolve: (ref: RefTarget) => unknown,
): boolean => {
  const textOf = (fields: readonly MappedField[]) =>
    JSON.stringify(fields.map(({ path, value, ref }) => JSON.stringify([path, ref ? resolve(ref) : value])).sort());
  return textOf(left) === textOf(right);
};

/**
 * Merges the parts of an object. A field belongs to the first part that has it, whole, and a facet likewise, whoever
 * reads: a reader who may not read the value in use does not get another in its place. Undefined when the reader may
 * read nothing of the object.
 */
export const project = ({ typename, parts }: Assembled, access: Access = EVERYTHING): Projected | undefined => {
  const readable = new Set(parts.filter((part) => access.part(part)));
  const facets = new Map<string, MappedFacet>();
  const withheld = new Set<string>();
  const conflicts: MappedConflict[] = [];

  const owners = new Map<string, { part: Part; fields: MappedField[] }>();
  for (const part of parts) {
    for (const field of new Set(part.fields.map(({ path }) => topField(path)))) {
      const fields = part.fields.filter(({ path }) => topField(path) === field);
      const owner = owners.get(field);
      if (!owner) {
        owners.set(field, { part, fields });
      } else if (
        readable.has(part) &&
        // That the value is the same as one the reader may not read is not told by leaving it out.
        (!readable.has(owner.part) || !isSameValue(owner.fields, fields, (ref) => ref))
      ) {
        conflicts.push({ field, fields, origin: creditOf(fields, part.origin) });
      }
    }
  }
  for (const part of parts) {
    for (const facet of part.facets) {
      const isFirst = !facets.has(facet.facet) && !withheld.has(facet.facet);
      const isReadable = access.facet(part, facet);
      if (isFirst && isReadable) {
        facets.set(facet.facet, facet);
      } else if (isFirst) {
        withheld.add(facet.facet);
      } else if (isReadable) {
        conflicts.push({ facet: facet.facet, fields: facet.fields, origin: facet.origin });
      }
    }
  }
  if (readable.size === 0 && facets.size === 0) {
    return undefined;
  }

  const keys = new Map<string, KeyOrigin>();
  for (const part of readable) {
    for (const key of part.keys) {
      if (key.resource !== undefined && !access.key?.(part, key)) {
        continue;
      }
      const id = JSON.stringify([key.source, key.id]);
      if (!keys.has(id)) {
        keys.set(id, key);
      }
    }
  }
  return {
    typename,
    keys: [...keys.values()],
    fields: [...owners.values()].flatMap(({ part, fields }) => (readable.has(part) ? fields : [])),
    facets: [...facets.values()],
    relations: [...readable].flatMap((part) => part.relations),
    withheld: [...withheld],
    conflicts,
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
      // Two mounts may refer to one object by different keys of it, which is no conflict.
      conflicts: object.conflicts.filter(({ field, fields }) => {
        const used = object.fields.filter(({ path }) => topField(path) === field);
        return used.length === 0 || !isSameValue(used, fields, (ref) => targetOf(ref) ?? ref);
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

/** The value a conflict holds: that of the field, or the facet's record. A ref is given as the key it refers by. */
export const conflictValue = ({ field, fields }: MappedConflict): unknown => {
  const props = toProps(
    fields.map((entry) => (entry.ref ? { ...entry, value: { source: entry.ref.source, id: entry.ref.id } } : entry)),
    () => undefined,
  );
  return field === undefined ? props : props[field];
};
