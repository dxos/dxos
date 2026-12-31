//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Obj, Ref } from '@dxos/echo';
import * as SchemaAST from '@dxos/effect/SchemaAST';

import { shortTypename } from '../Visualization/index.ts';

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

/** An operation as a reader is told of it. */
export type OperationDescription = {
  key: string;
  name: string;
  description?: string;
  icon?: string;
  /** The name of the plugin that contributes it. */
  plugin?: string;
  /** The fields of what it takes; none when that is not a struct. */
  inputs: OperationField[];
  /** The fields of what it gives; none when that is not a struct. */
  outputs: OperationField[];
  /** What it takes, as one type. */
  inputType: string;
  /** What it gives, as one type. */
  outputType: string;
};

/** An operation that takes or gives a type. */
export type TypeOperation = OperationDescription & {
  /** Whether the type is in what the operation takes. */
  input: boolean;
  /** Whether the type is in what the operation gives. */
  output: boolean;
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

/** What an operation's definition tells a reader. */
export const describeOperation = ({ meta, input, output, plugin }: OperationSignature): OperationDescription => {
  const key = String(meta.key);
  return {
    key,
    name: meta.name ?? key.split('.').at(-1) ?? key,
    ...(meta.description && { description: meta.description }),
    ...(meta.icon && { icon: meta.icon }),
    ...(plugin && { plugin }),
    inputs: getOperationFields(input.ast),
    outputs: getOperationFields(output.ast),
    inputType: describeOperationType(input.ast),
    outputType: describeOperationType(output.ast),
  };
};

/** A field as `since?: string`. */
export const describeField = ({ name, type, optional }: OperationField): string =>
  `${name}${optional ? '?' : ''}: ${type}`;

/** What an operation gives, a struct by its fields. */
export const describeOutput = ({ outputs, outputType }: Pick<OperationDescription, 'outputs' | 'outputType'>): string =>
  outputs.length > 0 ? `{ ${outputs.map(describeField).join(', ')} }` : outputType;

/** What an operation takes and gives, as `(repo: Ref<Repo>) → PullRequest[]`. */
export const describeSignature = (operation: OperationDescription): string =>
  `(${operation.inputs.map(describeField).join(', ')}) → ${describeOutput(operation)}`;

/** The operations whose input or output names the type, by name. */
export const getTypeOperations = (typename: string, definitions: readonly OperationSignature[]): TypeOperation[] => {
  const keys = new Set<string>();
  const operations = definitions.flatMap((definition): TypeOperation[] => {
    const key = String(definition.meta.key);
    const input = getSchemaTypenames(definition.input.ast).has(typename);
    const output = getSchemaTypenames(definition.output.ast).has(typename);
    if ((!input && !output) || keys.has(key)) {
      return [];
    }
    keys.add(key);
    return [{ ...describeOperation(definition), input, output }];
  });
  return operations.toSorted(
    (first, second) => first.name.localeCompare(second.name) || first.key.localeCompare(second.key),
  );
};
