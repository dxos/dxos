//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import * as SchemaAST from 'effect/SchemaAST';

import { Annotation, Ref, Type } from '@dxos/echo';
import { DXN, type URI } from '@dxos/keys';

import { SchemaError } from './errors.ts';

/**
 * How one property of an ECHO type appears in GraphQL.
 */
export type Shape =
  | { readonly kind: 'string' | 'number' | 'boolean' | 'json' }
  | { readonly kind: 'ref'; readonly target: string }
  | { readonly kind: 'struct'; readonly name: string; readonly fields: readonly Field[] }
  | { readonly kind: 'list'; readonly element: Shape };

export type Field = { readonly name: string; readonly shape: Shape };

/**
 * A list field ECHO derives for an object: its relations, or the objects that reference it.
 */
export type Edge =
  | { readonly kind: 'relation'; readonly name: string; readonly relation: string; readonly direction: Direction }
  | { readonly kind: 'incoming'; readonly name: string; readonly source: string; readonly property: string };

export type Direction = 'outgoing' | 'incoming';

/**
 * One ECHO type as GraphQL sees it; `name` is both the GraphQL type name and the key in {@link Model}.
 */
export type Entry = {
  readonly name: string;
  /** The root query field that lists the type. */
  readonly root: string;
  readonly uri: URI.URI;
  readonly fields: readonly Field[];
  readonly edges: readonly Edge[];
  /** Set on a relation: the names of the types at its ends. */
  readonly endpoints?: { readonly source?: string; readonly target?: string };
};

export type Model = ReadonlyMap<string, Entry>;

/** A GraphQL name; `__` opens the names GraphQL keeps for introspection. */
const NAME = /^(?!__)[_A-Za-z][_0-9A-Za-z]*$/;

/** The type names the schema defines for itself, besides those it derives from the ECHO types. */
const RESERVED = [
  'Query',
  'JSON',
  'Direction',
  'StringFilter',
  'NumberFilter',
  'BooleanFilter',
  'String',
  'Int',
  'Float',
  'Boolean',
  'ID',
];

/** The `where` fields that combine filters, which a property of the same name would hide. */
const LOGICAL = ['AND', 'OR', 'NOT'];

const FILTERABLE = ['string', 'number', 'boolean', 'struct'];

/** Scalar kinds, which can order a list. */
export const SORTABLE = ['string', 'number', 'boolean'];

/** Structs nested deeper than this are JSON, so a schema that never repeats an AST still ends. */
const MAX_DEPTH = 8;

const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** `com.example.type.hasManager` names the GraphQL type `HasManager`. */
const typeName = (typename: string): string => upperFirst(typename.slice(typename.lastIndexOf('.') + 1));

const isAbsent = (ast: SchemaAST.AST): boolean => SchemaAST.isUndefined(ast) || SchemaAST.isNull(ast);

const literalKind = (value: unknown): 'string' | 'number' | 'boolean' | 'json' => {
  switch (typeof value) {
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    default:
      return 'json';
  }
};

/**
 * Reads the ECHO types into the model the GraphQL schema is built from.
 * A property that has no GraphQL form (a reference to a type not listed, a name GraphQL rejects) is left out.
 * Two definitions that would share one GraphQL type name are a {@link SchemaError}.
 */
export const makeModel = (types: readonly Type.AnyEntity[]): Result.Result<Model, SchemaError> => {
  const named = new Map<string, Type.AnyEntity>();
  const byTypename = new Map<string, string>();
  for (const type of types) {
    const typename = Type.getTypename(type);
    const name = typeName(typename);
    if (!NAME.test(name)) {
      return Result.fail(new SchemaError({ message: `${typename} has no GraphQL name` }));
    }
    const other = named.get(name);
    if (other) {
      return Result.fail(
        new SchemaError({ message: `${typename} and ${Type.getTypename(other)} both map to the GraphQL type ${name}` }),
      );
    }
    named.set(name, type);
    byTypename.set(typename, name);
  }

  const problems: SchemaError[] = [];
  const report = (message: string) => {
    problems.push(new SchemaError({ message }));
  };

  const claimed = new Map<string, string>(RESERVED.map((name) => [name, 'the schema']));
  const claim = (name: string, owner: string) => {
    const other = claimed.get(name);
    if (other !== undefined) {
      report(`${owner} and ${other} both define the GraphQL type ${name}`);
    }
    claimed.set(name, owner);
  };

  // Holds a struct only while its fields are read, so a schema that contains itself links back to it and
  // a schema used by two fields is named after each.
  const structs = new Map<SchemaAST.AST, { kind: 'struct'; name: string; fields: Field[] }>();

  /** `suspended` holds the suspends followed since the last struct; meeting one again is a list of itself. */
  const shapeOf = (
    ast: SchemaAST.AST,
    name: string,
    depth: number,
    suspended: ReadonlySet<SchemaAST.AST> = new Set(),
  ): Shape | undefined => {
    if (SchemaAST.isSuspend(ast)) {
      return suspended.has(ast) ? { kind: 'json' } : shapeOf(ast.thunk(), name, depth, new Set([...suspended, ast]));
    }
    if (SchemaAST.isUnion(ast)) {
      const members = ast.types.filter((member) => !isAbsent(member));
      if (members.length === 1) {
        return shapeOf(members[0], name, depth, suspended);
      }
      const kinds = new Set(
        members.map((member) => (SchemaAST.isLiteral(member) ? literalKind(member.literal) : 'json')),
      );
      const [kind] = kinds;
      return { kind: kinds.size === 1 && kind !== undefined ? kind : 'json' };
    }
    const targets = Ref.getReferenceTargets(ast);
    if (targets.length > 0) {
      // A reference to several types, or to one not listed, has no single GraphQL type to return.
      const target = targets.length === 1 ? byTypename.get(typenameOf(targets[0])) : undefined;
      return target === undefined ? undefined : { kind: 'ref', target };
    }
    if (SchemaAST.isString(ast) || SchemaAST.isTemplateLiteral(ast)) {
      return { kind: 'string' };
    }
    if (SchemaAST.isNumber(ast)) {
      return { kind: 'number' };
    }
    if (SchemaAST.isBoolean(ast)) {
      return { kind: 'boolean' };
    }
    if (SchemaAST.isLiteral(ast)) {
      return { kind: literalKind(ast.literal) };
    }
    if (SchemaAST.isArrays(ast)) {
      if (ast.elements.length > 0 || ast.rest.length !== 1) {
        return { kind: 'json' };
      }
      const element = shapeOf(ast.rest[0], name, depth, suspended);
      return element === undefined ? undefined : { kind: 'list', element };
    }
    if (SchemaAST.isObjects(ast) && ast.indexSignatures.length === 0 && depth < MAX_DEPTH) {
      const existing = structs.get(ast);
      if (existing) {
        return existing;
      }
      const struct = { kind: 'struct' as const, name, fields: new Array<Field>() };
      structs.set(ast, struct);
      struct.fields.push(...fieldsOf(ast, name, depth + 1, false));
      structs.delete(ast);
      if (struct.fields.length === 0) {
        // GraphQL rejects a type with no fields.
        return { kind: 'json' };
      }
      claim(name, `the struct ${name}`);
      claim(`${name}Where`, `the filter of ${name}`);
      return struct;
    }
    return { kind: 'json' };
  };

  /** `entity` is false inside a nested struct, where `id` is a property like any other. */
  const fieldsOf = (ast: SchemaAST.AST, parent: string, depth: number, entity: boolean): Field[] => {
    const fields: Field[] = [];
    for (const property of SchemaAST.isObjects(ast) ? ast.propertySignatures : []) {
      const name = property.name;
      if (typeof name !== 'string' || !NAME.test(name) || (entity && name === 'id')) {
        continue;
      }
      const shape = shapeOf(property.type, `${parent}${upperFirst(name)}`, depth);
      if (!shape) {
        continue;
      }
      if (LOGICAL.includes(name) && FILTERABLE.includes(shape.kind)) {
        report(`${parent} has a property named ${name}, which its filter keeps for combining filters`);
      }
      fields.push({ name, shape });
    }
    return fields;
  };

  const entries = new Map<string, Entry>();
  const edges = new Map<string, Edge[]>([...named.keys()].map((name) => [name, []]));
  for (const [name, type] of named) {
    const schema = Type.getSchema(type);
    claim(name, `the type ${name}`);
    claim(`${name}Where`, `the filter of ${name}`);
    const fields = fieldsOf(schema.ast, name, 0, true);
    if (fields.some(({ shape }) => SORTABLE.includes(shape.kind))) {
      claim(`${name}Order`, `the order of ${name}`);
      claim(`${name}Field`, `the order of ${name}`);
    }
    const annotation = Type.isRelation(type) ? Annotation.getTypeAnnotation(schema) : undefined;
    const source = annotation?.sourceSchema ? byTypename.get(typenameOf(annotation.sourceSchema)) : undefined;
    const target = annotation?.targetSchema ? byTypename.get(typenameOf(annotation.targetSchema)) : undefined;
    const root = lowerFirst(name);
    for (const [end, other] of Object.entries({ source, target })) {
      if (other && fields.some((field) => field.name === end)) {
        report(`${name} has a property named ${end}, which names an end of the relation`);
      }
    }
    if (Type.isRelation(type)) {
      if (source) {
        edges.get(source)?.push({ kind: 'relation', name: root, relation: name, direction: 'outgoing' });
      }
      if (target) {
        edges.get(target)?.push({ kind: 'relation', name: `${root}Inverse`, relation: name, direction: 'incoming' });
      }
    }
    for (const field of fields) {
      const shape = field.shape.kind === 'list' ? field.shape.element : field.shape;
      if (shape.kind === 'ref') {
        edges
          .get(shape.target)
          ?.push({ kind: 'incoming', name: `${root}By${upperFirst(field.name)}`, source: name, property: field.name });
      }
    }
    entries.set(name, {
      name,
      root,
      uri: Type.getURI(type),
      fields,
      edges: [],
      endpoints: Type.isRelation(type) ? { source, target } : undefined,
    });
  }

  if (problems.length > 0) {
    return Result.fail(problems[0]);
  }

  const model = new Map<string, Entry>();
  for (const [name, entry] of entries) {
    const taken = new Set(['id', 'source', 'target', ...entry.fields.map((field) => field.name)]);
    const own: Edge[] = [];
    for (const edge of edges.get(name) ?? []) {
      if (taken.has(edge.name)) {
        return Result.fail(new SchemaError({ message: `${name} has two fields named ${edge.name}` }));
      }
      taken.add(edge.name);
      own.push(edge);
    }
    model.set(name, { ...entry, edges: own });
  }
  return Result.succeed(model);
};

/** The typename a type URI names; a stored type, named by its id, has none. */
const typenameOf = (uri: URI.URI): string => (DXN.isDXN(uri) ? DXN.getName(uri) : uri);
