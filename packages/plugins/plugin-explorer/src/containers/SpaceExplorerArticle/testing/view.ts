//
// Copyright 2026 DXOS.org
//

// What one reader has of the company, and what the screens ask of it: who reads a type, what an object is next to,
// and whether a value may be written. All of it is plain data over the access model.

import { Check } from '@dxos/permission';

import {
  type AccessModel,
  type Actor,
  GRAPH,
  type Scope,
  type Target,
  explain,
  facetTarget,
  partTarget,
  readAccess,
} from './access.ts';
import { COMPANY, type CompanyObject } from './company.ts';
import { EVERYTHING, type Linked, type MappedField, type Origin, type Part, link, project } from './mapping.ts';

/** The company as one reader has it; an entry is undefined where the reader has nothing of the object. */
export type View = {
  /** In the order of `COMPANY`, so that an index names the same object for every reader. */
  objects: readonly (Linked | undefined)[];
};

const views = new WeakMap<AccessModel, Map<string, View>>();

const EVERYONE = '';

/** The reader's view, made once for each reader. Nobody is the reader nothing is withheld from. */
export const viewOf = (model: AccessModel, actor?: Actor): View => {
  const made = views.get(model) ?? new Map<string, View>();
  views.set(model, made);
  const key = actor?.id ?? EVERYONE;
  const view = made.get(key) ?? {
    objects: link(COMPANY.map((object) => project(object, actor ? readAccess(model, actor, object) : EVERYTHING))),
  };
  made.set(key, view);
  return view;
};

const indexById = new Map<string, number>(COMPANY.map(({ id }, index) => [id, index]));

/** The object of that id as every source gave it, whoever reads. */
export const companyObject = (id: string | undefined): CompanyObject | undefined => {
  const index = id === undefined ? undefined : indexById.get(id);
  return index === undefined ? undefined : COMPANY[index];
};

const TITLES = ['fullName', 'name', 'title', 'blocks.0.text', 'body'];

/** The fields of a facet that say whose it is, the fullest first. */
const FACET_TITLES = ['name', 'displayName', 'handle', 'login'];

const textAt = (paths: readonly string[], fields: readonly MappedField[]): string | undefined =>
  paths
    .map((path) => fields.find((field) => field.path === path)?.value)
    .find((value): value is string => typeof value === 'string' && value.length > 0);

/**
 * What an object is called: the first of its fields that name things. One that only facet rows made has no fields, so
 * it is called what a facet calls it, which is worked out here and written nowhere.
 */
export const titleOf = ({ fields, facets, keys }: Pick<Linked, 'fields' | 'facets' | 'keys'>): string =>
  textAt(TITLES, fields) ??
  FACET_TITLES.map((path) =>
    textAt(
      [path],
      facets.flatMap((facet) => facet.fields),
    ),
  ).find((title) => title !== undefined) ??
  keys[0]?.id ??
  '';

/** What the object of that id is called in a reader's view; undefined where the reader has nothing of it. */
export const titleIn = ({ objects }: View, id: string): string | undefined => {
  const index = indexById.get(id);
  const object = index === undefined ? undefined : objects[index];
  return object && titleOf(object);
};

/** An object one ref or relation away. */
export type Neighbour = {
  /** `out` where the object refers to the neighbour, `in` where the neighbour refers to it. */
  direction: 'out' | 'in';
  /** The path of the ref, or the typename of the relation. */
  via: string;
  relation: boolean;
  id: string;
  typename: string;
  title: string;
};

/** The objects one step from an object in the reader's view, which holds no object the reader may not read. */
export const neighboursOf = ({ objects }: View, id: string): Neighbour[] => {
  const index = indexById.get(id);
  const object = index === undefined ? undefined : objects[index];
  if (index === undefined || !object) {
    return [];
  }
  const to = (direction: Neighbour['direction'], via: string, relation: boolean, target: number): Neighbour[] => {
    const other = objects[target];
    return other
      ? [{ direction, via, relation, id: COMPANY[target].id, typename: other.typename, title: titleOf(other) }]
      : [];
  };
  return [
    ...object.fields.flatMap(({ path, target }) => (target === undefined ? [] : to('out', path, false, target))),
    ...object.relations.flatMap(({ typename, target }) => to('out', typename, true, target)),
    ...objects.flatMap((other, from) => [
      ...(other?.fields ?? []).flatMap(({ path, target }) => (target === index ? to('in', path, false, from) : [])),
      ...(other?.relations ?? []).flatMap(({ typename, target }) =>
        target === index ? to('in', typename, true, from) : [],
      ),
    ]),
  ];
};

/** How much of a type an actor reads. */
export type Reader = { actor: Actor; visible: number; total: number };

/** Who reads each type, by typename: every actor that has at least one object of it, with how many of all there are. */
export const readersOf = (model: AccessModel): Record<string, Reader[]> => {
  const totals = new Map<string, number>();
  for (const { typename } of COMPANY) {
    totals.set(typename, (totals.get(typename) ?? 0) + 1);
  }
  const readers: Record<string, Reader[]> = {};
  for (const actor of model.actors) {
    const counts = new Map<string, number>();
    for (const object of viewOf(model, actor).objects) {
      if (object) {
        counts.set(object.typename, (counts.get(object.typename) ?? 0) + 1);
      }
    }
    for (const [typename, visible] of counts) {
      (readers[typename] ??= []).push({ actor, visible, total: totals.get(typename) ?? visible });
    }
  }
  return readers;
};

/** Whether a value may be written by the reader, and where it is not, which of the two things in the way it is. */
export type Writable =
  | { kind: 'writable' }
  /** The mount reads the column and has no way to write it. */
  | { kind: 'read-only-source' }
  /** The reader holds no grant to write it. */
  | { kind: 'denied'; result: Check.Result };

const writable = (model: AccessModel, actor: Actor | undefined, origin: Origin, target: Target): Writable => {
  if (origin.kind === 'orm' && !origin.writable) {
    return { kind: 'read-only-source' };
  }
  const result = actor && explain(model, actor, 'write', target);
  return !result || Check.isAllowed(result) ? { kind: 'writable' } : { kind: 'denied', result };
};

const sameOrigin = (left: Origin, right: Origin): boolean =>
  left.kind === right.kind &&
  (left.kind !== 'orm' || right.kind !== 'orm' || (left.mount === right.mount && left.table === right.table));

/** The part of an object that a value of that origin came from. */
const partOf = (object: CompanyObject, origin: Origin, has: (part: Part) => boolean): Part | undefined =>
  object.parts.find((part) => sameOrigin(part.origin, origin) && has(part)) ?? object.parts.find(has);

/** Whether the reader may write a field of the object, given where the reader's copy says it came from. */
export const fieldWritable = (
  model: AccessModel,
  actor: Actor | undefined,
  object: CompanyObject,
  field: string,
  origin: Origin,
): Writable => {
  const part = partOf(object, origin, ({ fields }) => fields.some(({ path }) => path.split('.')[0] === field));
  return writable(model, actor, origin, part ? partTarget(object, part) : { resource: GRAPH, id: object.id });
};

/** The target a facet of an object is, for a check; undefined where no source gave the object that facet. */
export const facetTargetOf = (object: CompanyObject, facet: string): Target | undefined => {
  const found = object.parts.flatMap(({ facets }) => facets).find((entry) => entry.facet === facet);
  return found && facetTarget(object, found);
};

/** Whether the reader may write a field of a facet of the object. */
export const facetWritable = (
  model: AccessModel,
  actor: Actor | undefined,
  object: CompanyObject,
  facet: string,
  origin: Origin,
): Writable => writable(model, actor, origin, facetTargetOf(object, facet) ?? { resource: GRAPH, id: object.id });

/** The resources that hold some part of an object of the type, which are the scopes a reader of it needs. */
export const resourcesOf = (typename: string): string[] => [
  ...new Set(
    COMPANY.filter((object) => object.typename === typename).flatMap(({ parts }) =>
      parts.filter(({ kind }) => kind !== 'facet').map(({ resource }) => resource ?? GRAPH),
    ),
  ),
];

/** The type most of whose objects lie in a resource, which is where a link from a scope leads. */
export const typeOfResource = (resource: string): string | undefined => {
  const counts = new Map<string, number>();
  for (const { typename, parts } of COMPANY) {
    if (
      parts.some((part) => (part.resource ?? GRAPH) === resource || part.facets.some((f) => f.resource === resource))
    ) {
      counts.set(typename, (counts.get(typename) ?? 0) + 1);
    }
  }
  return [...counts].sort(([, left], [, right]) => right - left)[0]?.[0];
};

/** What the object of that id is called, as one who reads everything has it. */
export const nameOf = (model: AccessModel, id: string): string => titleIn(viewOf(model), id) ?? id;

/** Where the Ontology tab is asked to go: a type's objects, or one of them. */
export type Goto = { typename: string; id?: string };

/** Where in the ontology a scope leads: to its object, or to the type it is of or has most of. */
export const gotoOf = (scope: Scope): Goto | undefined => {
  if (scope.kind === 'type') {
    return { typename: scope.typename };
  }
  if (scope.kind === 'object') {
    const object = companyObject(scope.object);
    return object && { typename: object.typename, id: object.id };
  }
  const typename = typeOfResource(scope.resource);
  return typename === undefined ? undefined : { typename };
};
