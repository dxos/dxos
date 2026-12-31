//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { Annotation, type Entity, type Type } from '@dxos/echo';

/** The fields of a facet: those of a struct whose values need no service to decode. */
export type Fields = { readonly [name: string]: Schema.Codec<unknown, unknown, never, never> };

/**
 * The ids of the facets an object has that this reader may not read. A reader's copy of the object carries it, so that
 * a facet that is withheld is told from one no system gave.
 */
export const WithheldAnnotation = Annotation.make({
  id: 'org.dxos.workspace.annotation.withheld',
  schema: Schema.Array(Schema.String),
});

/** What reading a facet gives: the record, nothing because no system gave one, or nothing because it is withheld. */
export type Value<T> = { _tag: 'present'; value: T } | { _tag: 'absent' } | { _tag: 'withheld' };

/** A facet whatever its fields are, as a list of them holds it. */
export interface Any {
  /** The key of the annotation, such as `io.alienlabs.facet.compensation`. */
  readonly id: string;
  /** The last part of the id, which code and tests name it by. */
  readonly name: string;
  /** What a reader calls it. */
  readonly label: string;
  /** The type whose objects may carry it. */
  readonly of: Type.AnyEntity;
  readonly fieldNames: readonly string[];
  /** Writes a record that was not built against the facet's fields, such as a row; fails if it does not fit them. */
  readonly put: (entity: Entity.Mutable<Entity.Unknown>, value: unknown) => void;
  /** Reads the record with no more known of it than that it is one. */
  readonly read: (entity: Entity.Unknown | Entity.Snapshot) => Value<Readonly<Record<string, unknown>>>;
}

/**
 * A named record of fields that an object of one type may carry beside its own, stored as an instance annotation
 * (the object's `meta.annotations`), so that a source can add to an object without a type or an object of its own.
 */
export interface Facet<F extends Fields> extends Any {
  readonly fields: F;
  /** Not keyed, so that `Filter.annotation` finds the objects that carry the facet. */
  readonly annotation: Annotation.Annotation<Schema.Struct.Type<F>>;
}

export type MakeProps<F extends Fields> = {
  id: string;
  label: string;
  of: Type.AnyEntity;
  fields: F;
};

/** Declares a facet; the fields are those of a struct, which the facet makes itself. */
export const make = <const F extends Fields>({ id, label, of, fields }: MakeProps<F>): Facet<F> => {
  const schema = Schema.Struct(fields);
  const annotation = Annotation.make({ id, schema });
  const decode = Schema.decodeUnknownSync(Schema.toType(schema));
  const facet: Facet<F> = {
    id,
    name: id.slice(id.lastIndexOf('.') + 1),
    label,
    of,
    fields,
    fieldNames: Object.keys(fields),
    annotation,
    put: (entity, value) => Annotation.set(entity, annotation, decode(value)),
    read: (entity) => read(entity, facet),
  };
  return facet;
};

/** The facet of an object, absent when no source gave it one or the reader may not read it. */
export const get = <F extends Fields>(
  entity: Entity.Unknown | Entity.Snapshot,
  facet: Facet<F>,
): Option.Option<Schema.Struct.Type<F>> => Annotation.get(entity, facet.annotation);

/** Writes the facet of an object, validated against its fields; call it inside `Obj.update`. */
export const set = <F extends Fields>(
  entity: Entity.Mutable<Entity.Unknown>,
  facet: Facet<F>,
  value: Schema.Struct.Type<F>,
): void => Annotation.set(entity, facet.annotation, value);

/** Reads a facet, telling one that is withheld from one that is absent. */
export const read = <F extends Fields>(
  entity: Entity.Unknown | Entity.Snapshot,
  facet: Facet<F>,
): Value<Schema.Struct.Type<F>> => {
  const value = get(entity, facet);
  if (Option.isSome(value)) {
    return { _tag: 'present', value: value.value };
  }
  const withheld = Option.getOrElse(Annotation.get(entity, WithheldAnnotation), (): readonly string[] => []);
  return { _tag: withheld.includes(facet.id) ? 'withheld' : 'absent' };
};

/** The facets of an object that are present or withheld, of those given; one that no system gave is left out. */
export const list = (
  entity: Entity.Unknown | Entity.Snapshot,
  facets: readonly Any[],
): { facet: Any; value: Exclude<ReturnType<Any['read']>, { _tag: 'absent' }> }[] =>
  facets.flatMap((facet) => {
    const value = facet.read(entity);
    return value._tag === 'absent' ? [] : [{ facet, value }];
  });
