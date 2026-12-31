//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Obj, Ref } from '@dxos/echo';
import * as SchemaAST from '@dxos/effect/SchemaAST';

import { shortTypename } from '../../util/index.ts';
import { type SchemaEdge, type SchemaModel } from './schema-model.ts';

/** The part of an operation's definition that says what it takes and gives. */
export type OperationSignature = {
  meta: { key: string; name?: string; description?: string; icon?: string };
  input: { ast: SchemaAST.AST };
  output: { ast: SchemaAST.AST };
  /** The name of the plugin that contributes it. */
  plugin?: string;
};

/** A named part of what an operation takes or gives. */
export type OperationField = {
  name: string;
  /** The type as a reader would write it. */
  type: string;
  optional: boolean;
};

/** An operation that takes or gives a type. */
export type TypeOperation = {
  key: string;
  name: string;
  description?: string;
  icon?: string;
  /** The name of the plugin that contributes it. */
  plugin?: string;
  /** Whether the type is in what the operation takes. */
  input: boolean;
  /** Whether the type is in what the operation gives. */
  output: boolean;
  /** The fields of what it takes; none when that is not a struct. */
  inputs: OperationField[];
  /** The fields of what it gives; none when that is not a struct. */
  outputs: OperationField[];
  /** What it takes, as one type. */
  inputType: string;
  /** What it gives, as one type. */
  outputType: string;
};

const typenameOf = (ast: SchemaAST.AST): string | undefined => Annotation.getTypeAnnotation(Schema.make(ast))?.typename;

/** A type as a reader would write it: `string`, `Repo`, `Ref<Repo>`, `Repo[]`, with a type named as its box is; a struct is an `object`. */
export const describeOperationType = (node: SchemaAST.AST, depth = 0): string => {
  // A suspended schema is the one way a type holds itself, so it is what the depth counts, with the arrays.
  const suspended = SchemaAST.isSuspend(node);
  const ast = SchemaAST.toType(suspended ? node.thunk() : node);
  if (suspended) {
    depth++;
  }
  const targets = Ref.getReferenceTargets(ast);
  if (targets.length > 0) {
    return `Ref<${targets.map((uri) => shortTypename(DXN.isDXN(uri) ? DXN.getName(uri) : uri)).join(' | ')}>`;
  }
  const typename = typenameOf(ast);
  if (typename) {
    return shortTypename(typename);
  }
  // A type nested this far says no more to a reader than that it is nested.
  if (depth > 2) {
    return '…';
  }
  switch (ast._tag) {
    case 'String':
    case 'TemplateLiteral':
      return 'string';
    case 'Number':
      return 'number';
    case 'Boolean':
      return 'boolean';
    case 'Void':
    case 'Undefined':
      return 'void';
    case 'Literal':
      return JSON.stringify(ast.literal);
    case 'Arrays': {
      const elements = [
        ...new Set([...ast.elements, ...ast.rest].map((element) => describeOperationType(element, depth + 1))),
      ].join(' | ');
      // The brackets bind to the last name alone, so a choice of types is put in parentheses.
      return `${elements.includes(' | ') ? `(${elements})` : elements || 'any'}[]`;
    }
    case 'Union': {
      const members = [...new Set(ast.types.map((type) => describeOperationType(type, depth)))].filter(
        (member) => member !== 'void',
      );
      return members.length > 4 ? `${members.slice(0, 4).join(' | ')} | …` : members.join(' | ') || 'void';
    }
    case 'Objects':
      return ast.propertySignatures.length === 0 && ast.indexSignatures.length > 0 ? 'record' : 'object';
    default:
      return 'any';
  }
};

/** The fields of a struct schema, in the order it declares them; a type of the space has none, as it is known by its name. */
export const getOperationFields = (node: SchemaAST.AST): OperationField[] => {
  const ast = SchemaAST.toType(node);
  return SchemaAST.isObjects(ast) && !typenameOf(ast)
    ? ast.propertySignatures.map(({ name, type }) => ({
        name: String(name),
        type: describeOperationType(type),
        optional: SchemaAST.isOptional(type),
      }))
    : [];
};

/**
 * The typenames a schema names: the types it holds and the types its refs point at, but not what those types refer to
 * in turn. A ref to any object names none.
 */
export const getSchemaTypenames = (root: SchemaAST.AST): ReadonlySet<string> => {
  const typenames = new Set<string>();
  const seen = new Set<SchemaAST.AST>();
  const add = (typename: string | undefined) => {
    if (typename && typename !== ANY_OBJECT) {
      typenames.add(typename);
    }
  };
  const visit = (node: SchemaAST.AST): void => {
    const ast = SchemaAST.isSuspend(node) ? node.thunk() : node;
    if (seen.has(ast)) {
      return;
    }
    seen.add(ast);
    const targets = Ref.getReferenceTargets(ast);
    if (targets.length > 0) {
      targets.forEach((uri) => add(DXN.isDXN(uri) ? DXN.getName(uri) : uri));
      return;
    }
    // A held type stands for itself: what it refers to is its own business, not the operation's.
    const typename = typenameOf(ast);
    if (typename) {
      add(typename);
      return;
    }
    switch (ast._tag) {
      case 'Objects':
        ast.propertySignatures.forEach(({ type }) => visit(type));
        ast.indexSignatures.forEach(({ type }) => visit(type));
        break;
      case 'Arrays':
        ast.elements.forEach(visit);
        ast.rest.forEach(visit);
        break;
      case 'Union':
        ast.types.forEach(visit);
        break;
      case 'Declaration':
        ast.typeParameters.forEach(visit);
        break;
    }
  };
  visit(SchemaAST.toType(root));
  return typenames;
};

const ANY_OBJECT = Annotation.getTypeAnnotation(Obj.Unknown)?.typename;

const nameOf = ({ key, name }: OperationSignature['meta']): string =>
  name ?? String(key).split('.').at(-1) ?? String(key);

/**
 * The types round one as its operations join them: an edge for every other type an operation of `typename` names,
 * called by the operation. It is an arrow from the type the operation takes to the one it gives, and a plain line
 * between two types it takes, or two it gives. `model` has the boxes of the types, of which the ones no such operation
 * names are left out; an operation that names `typename` alone has no line.
 */
export const createOperationModel = (
  { entities }: SchemaModel,
  typename: string,
  definitions: readonly OperationSignature[],
): SchemaModel => {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  if (!byId.has(typename)) {
    return { entities: [], edges: [] };
  }
  const joined = new Set([typename]);
  const edges = new Map<string, SchemaEdge>();
  const keys = new Set<string>();
  for (const { meta, input, output } of definitions) {
    const taken = getSchemaTypenames(input.ast);
    const given = getSchemaTypenames(output.ast);
    const key = String(meta.key);
    if ((!taken.has(typename) && !given.has(typename)) || keys.has(key)) {
      continue;
    }
    keys.add(key);
    const name = nameOf(meta);
    for (const id of new Set([...taken, ...given])) {
      if (!byId.has(id) || id === typename) {
        continue;
      }
      joined.add(id);
      const forward = taken.has(typename) && given.has(id);
      const back = taken.has(id) && given.has(typename);
      const add = (from: string, to: string, directed: boolean) =>
        edges.set(`${from}#${key}>${to}`, {
          id: `${from}#${key}>${to}`,
          from,
          to,
          label: name,
          cardinality: 'many-to-many',
          directed,
        });
      forward && add(typename, id, true);
      back && add(id, typename, true);
      !forward && !back && add(typename, id, false);
    }
  }
  return {
    entities: entities.filter(({ id }) => joined.has(id)),
    edges: [...edges.values()],
  };
};

/**
 * All the types as the operations join them: an arrow from each type an operation takes to each it gives, called by
 * the operation, and a plain line between the types of an operation that only takes, or only gives. Every box of
 * `model` is kept, joined or not.
 */
export const createOperationsModel = (
  { entities }: SchemaModel,
  definitions: readonly OperationSignature[],
): SchemaModel => {
  const ids = new Set(entities.map(({ id }) => id));
  const edges = new Map<string, SchemaEdge>();
  const keys = new Set<string>();
  for (const { meta, input, output } of definitions) {
    const key = String(meta.key);
    if (keys.has(key)) {
      continue;
    }
    keys.add(key);
    const taken = [...getSchemaTypenames(input.ast)].filter((id) => ids.has(id));
    const given = [...getSchemaTypenames(output.ast)].filter((id) => ids.has(id));
    const add = (from: string, to: string, directed: boolean) =>
      edges.set(`${from}#${key}>${to}`, {
        id: `${from}#${key}>${to}`,
        from,
        to,
        label: nameOf(meta),
        cardinality: 'many-to-many',
        directed,
      });
    const arrows = taken.flatMap((from) => given.filter((to) => to !== from).map((to) => [from, to]));
    if (arrows.length > 0) {
      arrows.forEach(([from, to]) => add(from, to, true));
    } else {
      const named = [...new Set([...taken, ...given])];
      named.forEach((from, index) => named.slice(index + 1).forEach((to) => add(from, to, false)));
    }
  }
  return { entities, edges: [...edges.values()] };
};

/** The operations whose input or output names the type, by name. */
export const getTypeOperations = (typename: string, definitions: readonly OperationSignature[]): TypeOperation[] => {
  const keys = new Set<string>();
  const operations = definitions.flatMap(({ meta, input, output, plugin }): TypeOperation[] => {
    const key = String(meta.key);
    const taken = getSchemaTypenames(input.ast).has(typename);
    const given = getSchemaTypenames(output.ast).has(typename);
    if ((!taken && !given) || keys.has(key)) {
      return [];
    }
    keys.add(key);
    return [
      {
        key,
        name: nameOf(meta),
        ...(meta.description && { description: meta.description }),
        ...(meta.icon && { icon: meta.icon }),
        ...(plugin && { plugin }),
        input: taken,
        output: given,
        inputs: getOperationFields(input.ast),
        outputs: getOperationFields(output.ast),
        inputType: describeOperationType(input.ast),
        outputType: describeOperationType(output.ast),
      },
    ];
  });
  return operations.toSorted(
    (first, second) => first.name.localeCompare(second.name) || first.key.localeCompare(second.key),
  );
};
