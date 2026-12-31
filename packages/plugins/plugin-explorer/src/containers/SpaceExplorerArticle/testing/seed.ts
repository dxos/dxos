//
// Copyright 2026 DXOS.org
//

import { Annotation, type Database, Obj, Ref, Relation, Type } from '@dxos/echo';
import { Channel, Task } from '@dxos/types';

import { COMPANY, COMPANY_TYPES, FACETS, REVIEWED, ReviewedAnnotation } from './company.ts';
import * as Facet from './Facet.ts';
import { type Linked, toProps } from './mapping.ts';
import * as Provenance from './Provenance.ts';
import { type View } from './view.ts';

/** How much of the company a reader was given. */
export type SeedResult = {
  /** The objects the reader has, of all there are. */
  visible: number;
  total: number;
  /** The facets that were left off the objects the reader has. */
  withheld: number;
};

const TYPES = new Map(COMPANY_TYPES.map((type) => [Type.getTypename(type), type]));

const FACET_DEFINITIONS = new Map(FACETS.map((facet) => [facet.id, facet]));

type Identity = { id: Obj.ID; [Obj.Meta]: { keys: { source: string; id: string }[] } };

/** The types whose own factory gives an object what no column holds. */
const FACTORIES: Readonly<Record<string, (props: Record<string, unknown>, identity: Identity) => Obj.Unknown>> = {
  // A channel owns the feed that backs it.
  [Type.getTypename(Channel.Channel)]: ({ name }, identity) =>
    Channel.make({ ...identity, ...(typeof name === 'string' && { name }) }),
};

/** What an object of a type starts with where no column says. */
const DEFAULTS: Readonly<Record<string, Record<string, unknown>>> = {
  [Type.getTypename(Task.Task)]: { subtasks: [] },
};

/**
 * Adds a reader's view of the company to the database: each object with its keys in `meta.keys`, each facet the
 * reader may read as an annotation, and a record of where every value came from.
 */
export const seedCompany = (db: Database.Database, { objects: linked }: View): SeedResult => {
  const made = new Map<number, Obj.Unknown | undefined>();

  const make = (index: number): Obj.Unknown | undefined => {
    if (made.has(index)) {
      return made.get(index);
    }
    // Marked before its refs are made, so that a cycle of refs ends.
    made.set(index, undefined);
    const object = linked[index];
    const type = object && TYPES.get(object.typename);
    if (!object || !type || !Type.isObject(type)) {
      return undefined;
    }
    const props = toProps(object.fields, (target) => {
      const referred = make(target);
      return referred && Ref.make(referred);
    });
    const identity: Identity = {
      id: COMPANY[index].id,
      [Obj.Meta]: { keys: object.keys.map(({ source, id }) => ({ source, id })) },
    };
    const created =
      FACTORIES[object.typename]?.(props, identity) ??
      Obj.make(type, { ...DEFAULTS[object.typename], ...props, ...identity });
    annotate(created, object);
    made.set(index, created);
    return created;
  };

  const annotate = (created: Obj.Unknown, object: Linked) =>
    Obj.update(created, (created) => {
      for (const { facet, fields } of object.facets) {
        const definition = FACET_DEFINITIONS.get(facet);
        if (definition) {
          definition.put(
            created,
            toProps(fields, () => undefined),
          );
        }
      }
      if (object.withheld.length > 0) {
        Annotation.set(created, Facet.WithheldAnnotation, object.withheld);
      }
      const reviewed = REVIEWED.find(
        ({ typename, key }) =>
          typename === object.typename && object.keys.some(({ source, id }) => source === key.source && id === key.id),
      );
      if (reviewed) {
        Annotation.set(created, ReviewedAnnotation, reviewed.on);
      }
      Annotation.set(created, Provenance.RecordAnnotation, Provenance.record(object));
    });

  const result = { visible: 0, total: COMPANY.length, withheld: 0 };
  linked.forEach((object, index) => {
    const created = make(index);
    if (!object || !created) {
      return;
    }
    result.visible++;
    result.withheld += object.withheld.length;
    // Added as an object of any type, since `add` infers no type from a type parameter.
    db.add<Obj.Unknown>(created);
  });
  linked.forEach((object, index) => {
    for (const { typename, target } of object?.relations ?? []) {
      const type = TYPES.get(typename);
      const [source, end] = [made.get(index), made.get(target)];
      if (type && Type.isRelation(type) && source && end) {
        db.add(Relation.make(type, { [Relation.Source]: source, [Relation.Target]: end }));
      }
    }
  });
  return result;
};
