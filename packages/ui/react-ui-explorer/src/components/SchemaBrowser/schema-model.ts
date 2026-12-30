//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { Annotation, DXN, Obj, Ref, Relation, Type } from '@dxos/echo';
import { FormatAnnotation, TypeFormat } from '@dxos/echo/Format';
import * as SchemaAST from '@dxos/effect/SchemaAST';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { getHashHue } from '@dxos/ui-theme';
import { type ChromaticPalette, type Hue, hues } from '@dxos/ui-types';

import { shortTypename } from '../../util/index.ts';
import { type SchemaFieldItem } from '../SchemaFields/index.ts';

export type SchemaField = {
  name: string;
  /** What the schema calls the property, unless that is only the name of its format. */
  title?: string;
  /** `string`, `number`, `boolean`, `enum`, `object`, `record`, `union`, `any`, `ref`, or the name of the format. */
  kind: string;
  /** Whether the field holds several of the kind. */
  many: boolean;
  /** Whether those are held in a map, by key, rather than in an array. */
  keyed?: boolean;
  /** The typename a `ref` points at; absent when it may point at any object. */
  target?: string;
};

const PRIMITIVE_KINDS = ['none', 'string', 'number', 'boolean', 'ref'];

/** The name ECHO gives a format, by the value its annotation holds: `markdown` is `Markdown`, `lnglat` is `GeoPoint`. */
const FORMAT_NAMES = new Map(
  Object.entries(TypeFormat)
    // The primitives keep the names the language gives them.
    .filter(([, value]) => !PRIMITIVE_KINDS.includes(String(value)))
    .map(([name, value]) => [String(value), name]),
);

/** What a ref to any object reads as, since it has no type to name. */
const ANY_REF = 'Ref<Object>';

/**
 * A field as `SchemaFields` lists it: a ref with the short name of its target, or to any object where it names
 * none, a format by its name, and `[]` or `{}` after several.
 */
export const toFieldItem = ({ name, kind, many, keyed, target }: SchemaField): SchemaFieldItem => ({
  name,
  type: `${target ? `Ref<${shortTypename(target)}>` : kind === 'ref' ? ANY_REF : (FORMAT_NAMES.get(kind) ?? kind)}${many ? (keyed ? '{}' : '[]') : ''}`,
  target,
});

/** A box: a type, a relation that has fields of its own, or a type that is referred to but not listed. */
export type SchemaEntity = {
  id: string;
  kind: 'object' | 'relation';
  typename: string;
  label: string;
  icon?: string;
  hue: Hue;
  fields: SchemaField[];
};

/** How many objects may be at each end: `from:to`, where a ref does not stop others from sharing its target. */
export type SchemaCardinality = 'many-to-one' | 'one-to-many' | 'many-to-many';

export type SchemaEdge = {
  id: string;
  from: string;
  to: string;
  /** The property (a dotted path when it is nested), or the short name of the relation. */
  label: string;
  cardinality: SchemaCardinality;
  /** An arrow to `to` when true and a plain line when false, in place of the ends the cardinality draws. */
  directed?: boolean;
};

export type SchemaModel = {
  entities: SchemaEntity[];
  edges: SchemaEdge[];
};

/**
 * The ids of the boxes a search text finds: those whose label, typename, or a field's name or title holds every word of
 * it, whatever the case. No text finds none, which is to say that nothing is searched for.
 */
export const searchEntities = (entities: readonly SchemaEntity[], text: string): string[] => {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  return entities
    .filter(({ label, typename, fields }) => {
      const names = [label, typename, ...fields.flatMap(({ name, title }) => [name, title ?? ''])].map((name) =>
        name.toLowerCase(),
      );
      return words.every((word) => names.some((name) => name.includes(word)));
    })
    .map(({ id }) => id);
};

/** The types a relation joins; an end that takes any object is absent. */
export const getRelationEnds = (type: Type.AnyRelation): { source?: string; target?: string } => {
  const annotation = Annotation.getTypeAnnotation(Type.getSchema(type));
  return { source: typenameOf(annotation?.sourceSchema), target: typenameOf(annotation?.targetSchema) };
};

/**
 * The entity-relationship model of `types`: a box per object type and an edge per ref property, nested ones included.
 * A relation is an edge between the types it joins, or a box joined to both when it has fields or joins a type to
 * itself. A ref to a type that is not listed, or to any object, has no edge: the field's row still names its type.
 */
export const createSchemaModel = (types: readonly Type.AnyEntity[]): SchemaModel => {
  const listed = latestVersions(types);
  const resolve = createResolver(listed);

  const entities = new Map<string, SchemaEntity>();
  const edges: SchemaEdge[] = [];
  const addEdge = (from: string, to: string, label: string, cardinality: SchemaCardinality) =>
    edges.push({ id: `${from}#${label}>${to}`, from, to, label, cardinality });

  for (const type of listed) {
    const typename = Type.getTypename(type);
    const { ast } = Type.getSchema(type);
    const fields = readFields(ast, resolve);
    if (Type.isRelation(type)) {
      const { source, target } = getRelationEnds(type);
      if (source && target && source !== target && fields.length === 0) {
        addEdge(source, target, shortTypename(typename), 'many-to-many');
        continue;
      }
      if (!source && !target) {
        continue;
      }
      source && addEdge(typename, source, 'source', 'many-to-one');
      target && addEdge(typename, target, 'target', 'many-to-one');
    }
    entities.set(typename, {
      id: typename,
      kind: Type.isRelation(type) ? 'relation' : 'object',
      typename,
      label: shortTypename(typename),
      ...getTypeStyle(type),
      fields,
    });
    for (const { path, targets, many, owned } of readRefs(ast, resolve)) {
      const cardinality = !many ? 'many-to-one' : owned ? 'one-to-many' : 'many-to-many';
      targets.forEach((target) => addEdge(typename, target, path, cardinality));
    }
  }

  return {
    entities: [...entities.values()],
    edges: edges.filter(({ from, to }) => entities.has(from) && entities.has(to)),
  };
};

/**
 * The part of the model about one type: the type, those an edge joins it to, and those edges. A relation drawn as a box
 * stands for a link, so what it joins the type to comes with it.
 */
export const getNeighborhood = ({ entities, edges }: SchemaModel, id: string): SchemaModel => {
  const touching = (ids: ReadonlySet<string>) => edges.filter(({ from, to }) => ids.has(from) || ids.has(to));
  const near = touching(new Set([id]));
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  const relations = new Set(
    near.flatMap(({ from, to }) => [from, to]).filter((end) => end !== id && byId.get(end)?.kind === 'relation'),
  );
  const kept = [...new Set([...near, ...touching(relations)])];
  const ids = new Set([id, ...kept.flatMap(({ from, to }) => [from, to])]);
  return { entities: entities.filter((entity) => ids.has(entity.id)), edges: kept };
};

/** A type an edge joins another to, with what the edges between the two are called. */
export type SchemaNeighbor = {
  entity: SchemaEntity;
  labels: string[];
};

/**
 * The types joined to one, apart by the way the edge runs: those that refer to it, and those it refers to. A type that
 * refers to itself is among neither, as it is the one in the middle.
 */
export const getNeighbors = (
  { entities, edges }: SchemaModel,
  id: string,
): { incoming: SchemaNeighbor[]; outgoing: SchemaNeighbor[] } => {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  const collect = (near: 'from' | 'to', far: 'from' | 'to'): SchemaNeighbor[] => {
    const neighbors = new Map<string, SchemaNeighbor>();
    for (const edge of edges) {
      const entity = byId.get(edge[far]);
      if (edge[near] !== id || edge[far] === id || !entity) {
        continue;
      }
      const neighbor = neighbors.get(entity.id) ?? { entity, labels: [] };
      neighbor.labels.push(edge.label);
      neighbors.set(entity.id, neighbor);
    }
    return [...neighbors.values()].toSorted((left, right) => left.entity.label.localeCompare(right.entity.label));
  };
  return { incoming: collect('to', 'from'), outgoing: collect('from', 'to') };
};

/** The type with the most edges, which a view of one type opens on; the first where none has any. */
export const getCentralEntity = ({ entities, edges }: SchemaModel): SchemaEntity | undefined => {
  const degree = new Map<string, number>();
  for (const { from, to } of edges) {
    degree.set(from, (degree.get(from) ?? 0) + 1);
    degree.set(to, (degree.get(to) ?? 0) + 1);
  }
  return entities.reduce<SchemaEntity | undefined>(
    (best, entity) => (!best || (degree.get(entity.id) ?? 0) > (degree.get(best.id) ?? 0) ? entity : best),
    undefined,
  );
};

/** The fields of a type in schema order, but its id; `types` name the targets of refs to types stored in a space. */
export const getTypeFields = (type: Type.AnyEntity, types: readonly Type.AnyEntity[] = []): SchemaField[] =>
  readFields(Type.getSchema(type).ast, createResolver([type, ...types]));

/** No property of a schema can have these names, so the ends of a relation never hide one of its fields. */
export const SOURCE_PATH = '@source';
export const TARGET_PATH = '@target';

/**
 * Every place in a type that holds refs, in schema order, after the ends of a relation; `types` name the targets as
 * for `getTypeFields`.
 */
export const getTypeRefs = (type: Type.AnyEntity, types: readonly Type.AnyEntity[] = []): SchemaRef[] => {
  const refs = readRefs(Type.getSchema(type).ast, createResolver([type, ...types]));
  if (!Type.isRelation(type)) {
    return refs;
  }
  const { source, target } = getRelationEnds(type);
  return [createEndRef('source', source), createEndRef('target', target), ...refs];
};

const createEndRef = (end: RelationEnd, target: string | undefined): SchemaRef => {
  const path = end === 'source' ? SOURCE_PATH : TARGET_PATH;
  return {
    path,
    properties: [{ name: path }],
    targets: target ? [target] : [],
    many: false,
    keyed: false,
    owned: false,
    end,
    routes: [[{ kind: 'end', end }]],
  };
};

/** A ref found in an object, with the key of the map that holds it. */
export type RefTarget = { ref: Ref.Unknown; key?: string };

/** The refs that `value`, an object of the type, holds at that place. */
export const readRefTargets = ({ routes }: Pick<SchemaRef, 'routes'>, value: object): RefTarget[] =>
  routes.flatMap((route) => followRoute(value, route));

const followRoute = (value: unknown, [step, ...rest]: RefRoute, key?: string): RefTarget[] => {
  if (!step) {
    return Ref.isRef(value) ? [{ ref: value, ...(key !== undefined && { key }) }] : [];
  }
  if (typeof value !== 'object' || value === null || Ref.isRef(value)) {
    return [];
  }
  switch (step.kind) {
    case 'end':
      return Relation.isRelation(value) || Relation.isSnapshot(value)
        ? [{ ref: Ref.fromURI(step.end === 'source' ? Relation.getSourceURI(value) : Relation.getTargetURI(value)) }]
        : [];
    case 'property':
      return followRoute(Reflect.get(value, step.name), rest, key);
    case 'items':
      return Array.isArray(value) ? value.slice(step.from).flatMap((item) => followRoute(item, rest, key)) : [];
    case 'entries':
      // An array has entries too, which the `items` route of a union of both already reads.
      return Array.isArray(value)
        ? []
        : Object.entries(value)
            .filter(([name]) => !step.except.includes(name))
            .flatMap(([name, entry]) => followRoute(entry, rest, key === undefined ? name : `${key}/${name}`));
  }
};

/**
 * The texts an object of the type holds in password fields, at any depth, so that no summary of it shows one.
 */
export const readSecrets = (type: Type.AnyEntity, object: object): Set<string> => {
  const secrets = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value === 'string') {
      value && secrets.add(value);
    } else if (typeof value === 'object' && value !== null && !Ref.isRef(value)) {
      Object.values(value).forEach(collect);
    }
  };
  const visit = (node: SchemaAST.AST, value: unknown): void => {
    if (value === undefined || value === null || Ref.isRef(value)) {
      return;
    }
    const ast = unwrap(node);
    if ([node, ast].some((candidate) => kindOfFormat(candidate) === TypeFormat.Password)) {
      collect(value);
      return;
    }
    // A text may be the password member of a union.
    if (SchemaAST.isUnion(ast)) {
      ast.types.forEach((member) => visit(member, value));
      return;
    }
    if (typeof value !== 'object') {
      return;
    }
    switch (ast._tag) {
      case 'Objects': {
        const named = ast.propertySignatures.map(({ name }) => String(name));
        ast.propertySignatures.forEach(({ name, type }) => visit(type, Reflect.get(value, name)));
        Object.entries(value)
          .filter(([name]) => !named.includes(name))
          .forEach(([, entry]) => ast.indexSignatures.forEach(({ type }) => visit(type, entry)));
        break;
      }
      case 'Arrays':
        Array.isArray(value) &&
          value.forEach((item, index) =>
            (index < ast.elements.length ? [ast.elements[index]] : ast.rest).forEach((element) => visit(element, item)),
          );
        break;
    }
  };
  visit(Type.getSchema(type).ast, object);
  return secrets;
};

/** The typename a type's URI names, unless it stands for any object. */
const typenameOf = (uri: string | undefined): string | undefined => {
  const name = uri !== undefined && DXN.isDXN(uri) ? DXN.getName(uri) : uri;
  return name === ANY_OBJECT ? undefined : name;
};

const ANY_OBJECT = Annotation.getTypeAnnotation(Obj.Unknown)?.typename;

/** The newest version of each type, since a registry may hold several. */
const latestVersions = (types: readonly Type.AnyEntity[]): Type.AnyEntity[] => {
  const latest = new Map<string, Type.AnyEntity>();
  for (const type of types) {
    const current = latest.get(Type.getTypename(type));
    if (!current || Type.getVersion(type).localeCompare(Type.getVersion(current), undefined, { numeric: true }) > 0) {
      latest.set(Type.getTypename(type), type);
    }
  }
  return [...latest.values()];
};

/** The newest version of the type of that name. */
export const findType = (types: readonly Type.AnyEntity[], typename: string): Type.AnyEntity | undefined =>
  latestVersions(types.filter((type) => Type.getTypename(type) === typename))[0];

const isChromatic = (value: string | undefined): value is ChromaticPalette => hues.some((hue) => hue === value);

/** The type's icon, and its hue unless that is neutral, which would make every type look alike. */
export const getTypeStyle = (type: Type.AnyEntity): Pick<SchemaEntity, 'icon' | 'hue'> => {
  const annotation = Annotation.IconAnnotation.get(Type.getSchema(type)).pipe(Option.getOrUndefined);
  return {
    ...(annotation && { icon: annotation.icon }),
    hue: isChromatic(annotation?.hue) ? annotation.hue : getHashHue(Type.getTypename(type)),
  };
};

type Resolve = (uri: string) => string | undefined;

/** Names the target of a ref; one to a type stored in a space names the stored object, not the typename. */
const createResolver = (types: readonly Type.AnyEntity[]): Resolve => {
  const typenames = new Map(types.map((type) => [Type.getURI(type).toString(), Type.getTypename(type)]));
  return (uri) => typenames.get(uri) ?? typenameOf(uri);
};

/** The type of a property without what wraps it: a union with nothing, and the thunk of a type that refers to itself. */
const unwrap = (ast: SchemaAST.AST): SchemaAST.AST => {
  if (SchemaAST.isSuspend(ast)) {
    return unwrap(ast.thunk());
  }
  const present = SchemaAST.isUnion(ast) ? ast.types.filter(({ _tag }) => _tag !== 'Undefined' && _tag !== 'Null') : [];
  return SchemaAST.isUnion(ast) && present.length === 1 && ast.types.length > 1 ? unwrap(present[0]) : ast;
};

/** What an array or a map holds, through any depth of them; a type that is neither holds itself. */
const contentOf = (ast: SchemaAST.AST): { inner: SchemaAST.AST; many: boolean; keyed: boolean } => {
  const element = SchemaEx.getArrayElementType(ast);
  if (element) {
    return { ...contentOf(unwrap(element)), many: true };
  }
  if (SchemaAST.isObjects(ast) && ast.propertySignatures.length === 0 && ast.indexSignatures.length === 1) {
    return { ...contentOf(unwrap(ast.indexSignatures[0].type)), many: true, keyed: true };
  }
  return { inner: ast, many: false, keyed: false };
};

/** Every object has an id, so it says nothing about the type. */
const propertiesOf = (ast: SchemaAST.AST): readonly SchemaAST.PropertySignature[] =>
  SchemaAST.getPropertySignatures(ast).filter(({ name }) => typeof name === 'string' && name !== 'id');

const readFields = (ast: SchemaAST.AST, resolve: Resolve): SchemaField[] =>
  propertiesOf(ast).map((property) => {
    const type = unwrap(property.type);
    const format = kindOfFormat(type) ?? kindOfFormat(property.type);
    const element = format ? undefined : SchemaEx.getArrayElementType(type);
    const inner = element ? unwrap(element) : type;
    const title = titleOf(property.type);
    const named = { name: String(property.name), ...(title && { title }) };
    const content = contentOf(type);
    const uri = Ref.getReferenceTarget(content.inner);
    if (uri) {
      const target = resolve(uri);
      return {
        ...named,
        kind: 'ref',
        many: content.many,
        ...(content.keyed && { keyed: true }),
        ...(target && { target }),
      };
    }
    return { ...named, kind: format ?? kindOf(inner), many: element !== undefined };
  });

/** Titles the shared format schemas carry, which a property that uses one as it is inherits. */
const FORMAT_TITLES = ['Currency', 'Email', 'GeoPoint', 'Integer', 'Percent', 'Timestamp', 'URL'];

const titleOf = (ast: SchemaAST.AST): string | undefined =>
  [ast, SchemaEx.unwrapOptional(ast)]
    .map(SchemaAST.getTitleAnnotation)
    .find((title): title is string => typeof title === 'string' && !FORMAT_TITLES.includes(title));

/** Formats that say how a value is edited rather than what it is. */
const PLAIN_FORMATS: readonly TypeFormat[] = [
  TypeFormat.None,
  TypeFormat.String,
  TypeFormat.Number,
  TypeFormat.Boolean,
  TypeFormat.SingleSelect,
  TypeFormat.MultiSelect,
];

const kindOfFormat = (ast: SchemaAST.AST): string | undefined =>
  FormatAnnotation.getFromAst(ast).pipe(
    Option.filter((format) => !PLAIN_FORMATS.includes(format)),
    Option.getOrUndefined,
  );

const kindOf = (ast: SchemaAST.AST): string => {
  const format = kindOfFormat(ast);
  if (format) {
    return format;
  }
  if (SchemaAST.isLiteral(ast) || SchemaEx.isLiteralUnion(ast)) {
    return 'enum';
  }
  switch (ast._tag) {
    case 'String':
    case 'TemplateLiteral':
      return 'string';
    case 'Number':
      return 'number';
    case 'Boolean':
      return 'boolean';
    case 'Objects':
      return ast.propertySignatures.length === 0 && ast.indexSignatures.length > 0 ? 'record' : 'object';
    case 'Arrays':
    case 'Declaration':
    case 'ObjectKeyword':
      return 'object';
    case 'Union':
      return 'union';
    default:
      return 'any';
  }
};

export const RELATION_ENDS = ['source', 'target'] as const;

export type RelationEnd = (typeof RELATION_ENDS)[number];

/** One step from an object towards the refs in it; `entries` leaves out the properties the schema declares by name. */
type RefStep =
  | { kind: 'end'; end: RelationEnd }
  | { kind: 'property'; name: string }
  | { kind: 'items'; from: number }
  | { kind: 'entries'; except: string[] };

type RefRoute = readonly RefStep[];

/** A place in a type that holds refs. */
export type SchemaRef = {
  /** The names of the properties that lead to it, joined by dots. */
  path: string;
  /** Those properties, with the titles the schema gives them. */
  properties: Pick<SchemaField, 'name' | 'title'>[];
  /** The typenames the refs point at; none when they may point at any object. */
  targets: string[];
  /** Whether an array or a map on the way makes several refs possible. */
  many: boolean;
  /** Whether a map on the way gives each ref a key. */
  keyed: boolean;
  /** Whether the object is the parent of what it refers to. */
  owned: boolean;
  /** Which end of a relation it is, rather than a property. */
  end?: RelationEnd;
  /** The ways to read the refs from an object, of which a union may have several. */
  routes: RefRoute[];
};

type RefVisit = Pick<SchemaRef, 'properties' | 'owned'> & { route: RefRoute };

/** Every ref in the schema, those inside nested structs, arrays, maps and unions included, once for each path. */
const readRefs = (root: SchemaAST.AST, resolve: Resolve): SchemaRef[] => {
  const refs = new Map<string, SchemaRef>();
  const addRef = ({ properties, owned, route }: RefVisit, targets: readonly string[]) => {
    const path = properties.map(({ name }) => name).join('.');
    const known = refs.get(path);
    const isKnown = known?.routes.some((other) => JSON.stringify(other) === JSON.stringify(route));
    refs.set(path, {
      path,
      properties,
      targets: [...new Set([...(known?.targets ?? []), ...targets])],
      many: known?.many || route.some(({ kind }) => kind !== 'property'),
      keyed: known?.keyed || route.some(({ kind }) => kind === 'entries'),
      owned: known?.owned || owned,
      routes: [...(known?.routes ?? []), ...(isKnown ? [] : [route])],
    });
  };
  const visit = (node: SchemaAST.AST, at: RefVisit, ancestors: readonly SchemaAST.AST[]): void => {
    const ast = unwrap(node);
    if (ancestors.includes(ast)) {
      return;
    }
    // A ref to a union of types names each member; one to any object names none.
    const uris = Ref.getReferenceTargets(ast);
    if (uris.length > 0) {
      addRef(
        at,
        uris.flatMap((uri) => resolve(uri) ?? []),
      );
      return;
    }
    const below = [...ancestors, ast];
    const follow = (type: SchemaAST.AST, step: RefStep, next: Partial<RefVisit> = {}) =>
      visit(type, { ...at, ...next, route: [...at.route, step] }, below);
    switch (ast._tag) {
      case 'Objects':
        propertiesOf(ast).forEach(({ name: key, type }) => {
          const name = String(key);
          const title = titleOf(type);
          follow(
            type,
            { kind: 'property', name },
            { properties: [...at.properties, { name, ...(title && { title }) }], owned: isOwner(type) },
          );
        });
        ast.indexSignatures.forEach(({ type }) =>
          follow(type, { kind: 'entries', except: ast.propertySignatures.map(({ name }) => String(name)) }),
        );
        break;
      case 'Arrays':
        ast.elements.forEach((element, index) => follow(element, { kind: 'property', name: String(index) }));
        ast.rest.forEach((element) => follow(element, { kind: 'items', from: ast.elements.length }));
        break;
      case 'Union':
        ast.types.forEach((type) => visit(type, at, below));
        break;
    }
  };
  visit(root, { properties: [], owned: false, route: [] }, []);
  return [...refs.values()];
};

/** Whether the property owns what it refers to, so that no other object refers to it in the same way. */
const isOwner = (ast: SchemaAST.AST): boolean =>
  [ast, SchemaEx.unwrapOptional(ast)].some((node) =>
    Annotation.SetParent.getFromAst(node).pipe(Option.exists(({ value, override }) => value && override)),
  );

export type Direction = 'up' | 'down' | 'left' | 'right';

/** A box as it is drawn: its centre is what a direction is measured from. */
export type Box = { id: string; x: number; y: number; width: number; height: number };

/** How much further a box off the line of travel counts than one on it, so a row or column is followed before it is left. */
const OFF_AXIS_WEIGHT = 2;

/**
 * The box an arrow key moves to from `from`: the nearest one whose centre lies that way, a box off the line of travel
 * counting as further away. No box that way gives none, so the selection stays at the edge of the drawing.
 */
export const nextBox = (boxes: readonly Box[], from: string, direction: Direction): string | undefined => {
  const centre = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 });
  const origin = boxes.find(({ id }) => id === from);
  if (!origin) {
    return undefined;
  }

  const start = centre(origin);
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'left' || direction === 'up' ? -1 : 1;
  let best: { id: string; cost: number } | undefined;
  for (const box of boxes) {
    if (box.id === from) {
      continue;
    }
    const { x, y } = centre(box);
    const along = sign * (horizontal ? x - start.x : y - start.y);
    const across = Math.abs(horizontal ? y - start.y : x - start.x);
    // Within a quarter turn of the direction, so a box is reached by one key and not by two.
    if (along <= 0 || across > along) {
      continue;
    }
    const cost = along + OFF_AXIS_WEIGHT * across;
    if (!best || cost < best.cost) {
      best = { id: box.id, cost };
    }
  }

  return best?.id;
};
