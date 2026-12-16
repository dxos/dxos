// Copyright 2025 DXOS.org

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as AppAnnotation from '@dxos/app-toolkit/AppAnnotation';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as ContainerModel from '@dxos/app-toolkit/ContainerModel';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { SpaceProperties } from '@dxos/client-protocol';
import * as Operation from '@dxos/compute/Operation';
import { Annotation, Collection, Database, Entity, Filter, Obj, Query, Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { isNonNullable } from '@dxos/util';

import { SpaceOperation } from '#types';

const handler: Operation.WithHandler<typeof SpaceOperation.RemoveObjects> = SpaceOperation.RemoveObjects.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* (input) {
      // Optional: a headless host (edge operation-service, `dx mcp serve`) has a capability manager
      // but contributes no layout, and removal must still unlink and delete there.
      const layout = yield* Capabilities.getAtomValueOption(AppCapabilities.Layout);
      invariant(
        (input.objects == null) !== (input.refs == null),
        'Pass exactly one of `objects` (held) or `refs` (referenced).',
      );
      const { db } = yield* Database.Service;
      const entities = input.objects ?? (yield* Effect.forEach(input.refs ?? [], (ref) => Database.load(ref)));
      invariant(
        entities.every((entity) => Entity.isEntity(entity) && Entity.getDatabase(entity)?.spaceId === db.spaceId),
        `Every object must belong to space ${db.spaceId}.`,
      );

      // A space created outside Composer (EDGE, `dx`) can have no root collection; the objects are
      // still removed, there is just no collection to unlink them from.
      const parentCollection = input.target ?? (yield* loadRootCollection());

      // Type entities (persisted schemas) live outside collections — `findIndex` will
      // return -1 for them and the splice/active-tracking branches are skipped.
      const indices = entities.map((entity) =>
        Obj.instanceOf(Collection.Collection, parentCollection)
          ? parentCollection.objects.findIndex((ref) => ref.peek() === entity)
          : -1,
      );

      // `db.remove` cascades to objects owned via the ECHO parent edge, so those can have planks open
      // too — a project's chats are the live case. Collected before the removal, while the parent
      // edges still resolve; a plank left pointing at a removed object cannot be closed by the user.
      const cascaded = yield* collectOwnedDescendants(entities);
      const wasActive = Option.match(layout, {
        onNone: () => [],
        onSome: (layout) =>
          [...entities.map((entity) => entity.id), ...cascaded.map((descendant) => descendant.id)]
            .map((id) => layout.active.find((graphId) => graphId.endsWith(id)))
            .filter(isNonNullable),
      });

      const containerSlots: SpaceOperation.ContainerSlot[] = [];
      for (const entity of entities) {
        const slot = unlinkFromContainer(entity);
        if (slot) {
          containerSlots.push(slot);
        }

        if (Obj.instanceOf(Collection.Collection, parentCollection)) {
          const index = parentCollection.objects.findIndex((ref) => ref.peek() === entity);
          if (index !== -1) {
            Obj.update(parentCollection, (parentCollection) => {
              parentCollection.objects.splice(index, 1);
            });
          }
        }

        db.remove(entity);
      }

      if (wasActive.length > 0) {
        yield* Operation.invoke(LayoutOperation.Close, { subject: wasActive });
      }

      return {
        objects: entities,
        parentCollection,
        indices,
        containerSlots,
        cascaded,
        wasActive,
      };
    }),
  ),
);
export default handler;

/**
 * Drops the object from the list its parent declares with `ContainerAnnotation` (a presentation's slides), which
 * `db.remove` leaves behind as a dangling ref; returns where it was so a restore can relink it.
 */
const unlinkFromContainer = (entity: unknown): SpaceOperation.ContainerSlot | undefined => {
  const container = Obj.isObject(entity) ? getContainer(Obj.getParent(entity)) : undefined;
  const index = container && Obj.isObject(entity) ? ContainerModel.indexOf(container, entity) : -1;
  if (!container || !Obj.isObject(entity) || index === -1) {
    return undefined;
  }
  ContainerModel.unlink({ container, object: entity });
  return { id: entity.id, container: container.object, property: container.property, index };
};

const getContainer = (object: Obj.Unknown | undefined): ContainerModel.Container | undefined => {
  const type = object && Obj.getType(object);
  const annotation = type && Option.getOrUndefined(AppAnnotation.ContainerAnnotation.get(Type.getSchema(type)));
  // An optional list field may be unset, and ContainerModel requires a list.
  return object && annotation && Array.isArray(Obj.getValue(object, [annotation.property]))
    ? { object, property: annotation.property }
    : undefined;
};

const loadRootCollection = Effect.fnUntraced(function* () {
  const [properties] = yield* Database.query(Filter.type(SpaceProperties)).run;
  const ref = properties
    ? Annotation.get(properties, AppAnnotation.RootCollectionAnnotation).pipe(Option.getOrUndefined)
    : undefined;
  return ref ? yield* Database.load(ref) : undefined;
});

/** Parent hops ECHO traces a removal through (`ObjectCore.isDeleted`); a deeper descendant stays live. */
const MAX_CASCADE_DEPTH = 10;

/**
 * Every object owned (transitively, by the ECHO parent edge) by one of `entities` and not itself among them — i.e.
 * what `db.remove` will cascade to. Must run before the removal, while the parent edges still resolve.
 * The walk stops at {@link MAX_CASCADE_DEPTH} levels, where the removal stops; the visited set (seeded with the
 * roots, so a parent edge looping back cannot re-enqueue one) keeps cyclic data from repeating a level.
 */
const collectOwnedDescendants = Effect.fnUntraced(function* (entities: readonly unknown[]) {
  const roots: Obj.Unknown[] = entities.filter(Obj.isObject);
  const visited = new Set(roots.map((object) => object.id));
  const descendants: SpaceOperation.CascadedObject[] = [];
  let frontier = roots;
  for (let depth = 0; depth < MAX_CASCADE_DEPTH && frontier.length > 0; depth++) {
    const next: Obj.Unknown[] = [];
    for (const object of frontier) {
      const db = Obj.getDatabase(object);
      if (!db) {
        continue;
      }

      const children = yield* Effect.promise(() => db.query(Query.select(Filter.id(object.id)).children()).run());
      for (const child of children) {
        if (Obj.isObject(child) && !visited.has(child.id)) {
          visited.add(child.id);
          descendants.push({ id: child.id, typename: Obj.getTypename(child), parent: object.id });
          next.push(child);
        }
      }
    }
    frontier = next;
  }

  return descendants;
});
