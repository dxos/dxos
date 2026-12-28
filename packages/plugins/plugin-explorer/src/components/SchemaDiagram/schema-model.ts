//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { Annotation, DXN, Obj, Ref, Type } from '@dxos/echo';
import { FormatAnnotation, TypeFormat } from '@dxos/echo/Format';
import * as SchemaAST from '@dxos/effect/SchemaAST';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { getHashHue } from '@dxos/ui-theme';
import { type ChromaticPalette, type Hue, hues } from '@dxos/ui-types';

import { shortTypename } from '../Visualization/index.ts';

export type SchemaField = {
  name: string;
  /** What the schema calls the property, unless that is only the name of its format. */
  title?: string;
  /** `string`, `number`, `boolean`, `enum`, `object`, `record`, `union`, `any`, `ref`, or the name of the format. */
  kind: string;
  /** Whether the field holds an array of the kind. */
  many: boolean;
  /** The typename a `ref` points at; absent when it may point at any object. */
  target?: string;
};

/** A box: a type, a relation that has fields of its own, or a type that is referred to but not listed. */
export type SchemaEntity = {
  id: string;
  kind: 'object' | 'relation' | 'missing';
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
};

export type SchemaModel = {
  entities: SchemaEntity[];
  edges: SchemaEdge[];
};

/** The types a relation joins; an end that takes any object is absent. */
export const getRelationEnds = (type: Type.AnyRelation): { source?: string; target?: string } => {
  const annotation = Annotation.getTypeAnnotation(Type.getSchema(type));
  return { source: typenameOf(annotation?.sourceSchema), target: typenameOf(annotation?.targetSchema) };
};

/**
 * The entity-relationship model of `types`: a box per object type and an edge per ref property, nested ones included.
 * A relation is an edge between the types it joins, or a box joined to both when it has fields or joins a type to
 * itself. A ref to a type that is not listed ends on a `missing` box, and one to any object has no edge.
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
    for (const { path, target, many, owned } of readRefs(ast, resolve)) {
      addEdge(typename, target, path, !many ? 'many-to-one' : owned ? 'one-to-many' : 'many-to-many');
    }
  }

  for (const id of edges.flatMap(({ from, to }) => [from, to])) {
    if (!entities.has(id)) {
      entities.set(id, {
        id,
        kind: 'missing',
        typename: id,
        label: shortTypename(id),
        hue: 'neutral',
        fields: [],
      });
    }
  }

  return { entities: [...entities.values()], edges };
};

/** The fields of a type in schema order, but its id; `types` name the targets of refs to types stored in a space. */
export const getTypeFields = (type: Type.AnyEntity, types: readonly Type.AnyEntity[] = []): SchemaField[] =>
  readFields(Type.getSchema(type).ast, createResolver([type, ...types]));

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

/** The type of a property without what wraps it: an optional marker, and the thunk of a type that refers to itself. */
const unwrap = (ast: SchemaAST.AST): SchemaAST.AST => {
  const inner = SchemaEx.unwrapOptional(ast);
  return SchemaAST.isSuspend(inner) ? unwrap(inner.thunk()) : inner;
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
    const uri = Ref.getReferenceTarget(inner);
    const target = uri && resolve(uri);
    const title = titleOf(property.type);
    return {
      name: String(property.name),
      ...(title && { title }),
      kind: uri ? 'ref' : (format ?? kindOf(inner)),
      many: element !== undefined,
      ...(target && { target }),
    };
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

type SchemaRef = { path: string; target: string; many: boolean; owned: boolean };

/** Every typed ref in the schema, those inside nested structs, arrays and unions included, once for each path. */
const readRefs = (root: SchemaAST.AST, resolve: Resolve): SchemaRef[] => {
  const refs = new Map<string, SchemaRef>();
  const visit = (node: SchemaAST.AST, at: Omit<SchemaRef, 'target'>, ancestors: readonly SchemaAST.AST[]): void => {
    const ast = unwrap(node);
    if (ancestors.includes(ast)) {
      return;
    }
    const uri = Ref.getReferenceTarget(ast);
    if (uri) {
      const target = resolve(uri);
      target && refs.set(`${at.path}>${target}`, { ...at, target });
      return;
    }
    const below = [...ancestors, ast];
    switch (ast._tag) {
      case 'Objects':
        propertiesOf(ast).forEach((property) => {
          const name = String(property.name);
          visit(
            property.type,
            { ...at, path: at.path ? `${at.path}.${name}` : name, owned: isOwner(property.type) },
            below,
          );
        });
        ast.indexSignatures.forEach(({ type }) => visit(type, { ...at, many: true }, below));
        break;
      case 'Arrays':
        ast.elements.forEach((element) => visit(element, at, below));
        ast.rest.forEach((element) => visit(element, { ...at, many: true }, below));
        break;
      case 'Union':
        ast.types.forEach((type) => visit(type, at, below));
        break;
    }
  };
  visit(root, { path: '', many: false, owned: false }, []);
  return [...refs.values()];
};

/** Whether the property owns what it refers to, so that no other object refers to it in the same way. */
const isOwner = (ast: SchemaAST.AST): boolean =>
  [ast, SchemaEx.unwrapOptional(ast)].some((node) =>
    Annotation.SetParent.getFromAst(node).pipe(Option.exists(({ value, override }) => value && override)),
  );
