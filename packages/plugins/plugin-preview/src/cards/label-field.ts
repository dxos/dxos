//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { Annotation, Type } from '@dxos/echo';

/** The field an object's label is read from: the first field of its type's `LabelAnnotation` that holds a value. */
export const getLabelField = (type: Type.AnyEntity | undefined, values: object): string | undefined => {
  const fields = type
    ? Annotation.LabelAnnotation.get(Type.getSchema(type)).pipe(Option.getOrElse((): string[] => []))
    : [];
  return fields.find((field) => Reflect.get(values, field) != null);
};
