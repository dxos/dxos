//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { Annotation, Type } from '@dxos/echo';
import * as SchemaEx from '@dxos/effect/SchemaEx';

const isJsonPath = Schema.is(SchemaEx.JsonPath);

/**
 * The field an object's label is read from: the first of its type's `LabelAnnotation` (`name` when it has none) whose
 * value makes a label, by the rules of `Entity.getLabel`.
 */
export const getLabelField = (type: Type.AnyEntity | undefined, values: object): string | undefined => {
  if (!type) {
    return undefined;
  }
  const fields = Annotation.LabelAnnotation.get(Type.getSchema(type)).pipe(Option.getOrElse(() => ['name']));
  return fields.find((field) => {
    const value: unknown = isJsonPath(field) ? SchemaEx.getField(values, field) : undefined;
    return typeof value === 'string'
      ? value.trim().length > 0
      : typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint';
  });
};
