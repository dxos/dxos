//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Obj, Ref } from '@dxos/echo';
import * as SchemaAST from '@dxos/effect/SchemaAST';

/** The part of an operation's definition that says what it takes and gives. */
export type OperationSignature = {
  meta: { key: string; name?: string; description?: string; icon?: string };
  input: { ast: SchemaAST.AST };
  output: { ast: SchemaAST.AST };
};

/** An operation that takes or gives a type. */
export type TypeOperation = {
  key: string;
  name: string;
  description?: string;
  icon?: string;
  /** Whether the type is in what the operation takes. */
  input: boolean;
  /** Whether the type is in what the operation gives. */
  output: boolean;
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
    const typename = Annotation.getTypeAnnotation(Schema.make(ast))?.typename;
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

/** The operations whose input or output names the type, in the order given. */
export const getTypeOperations = (typename: string, definitions: readonly OperationSignature[]): TypeOperation[] => {
  const keys = new Set<string>();
  return definitions.flatMap(({ meta, input, output }) => {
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
        name: meta.name ?? key.split('.').at(-1) ?? key,
        ...(meta.description && { description: meta.description }),
        ...(meta.icon && { icon: meta.icon }),
        input: taken,
        output: given,
      },
    ];
  });
};
