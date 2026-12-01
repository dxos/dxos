//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import * as AppAnnotation from '@dxos/app-toolkit/AppAnnotation';
import * as ContainerModel from '@dxos/app-toolkit/ContainerModel';
import { Annotation, Collection, type Entity, Obj, Ref } from '@dxos/echo';
import { type Space } from '@dxos/react-client/echo';

/**
 * Adds entities to the space's root collection so plugin-space builds app-graph nodes for them —
 * making object-scoped graph actions (e.g. the comment toolbar) resolvable and the objects
 * navigable. Creates the root collection if the space has none: stories create their space via the
 * raw client API, which skips the space-plugin create flow that would otherwise set it up.
 */
export const addToRootCollection = (space: Space, objects: Entity.Unknown[]): void => {
  const existing = Annotation.get(space.properties, AppAnnotation.RootCollectionAnnotation).pipe(Option.getOrUndefined);
  let collection = existing?.target;
  if (!collection) {
    const created = space.db.add(Collection.make({ objects: [] }));
    Obj.update(space.properties, (properties) => {
      Annotation.set(properties, AppAnnotation.RootCollectionAnnotation, Ref.make(created));
    });
    collection = created;
  }

  const container = ContainerModel.collection(collection);
  for (const object of objects) {
    ContainerModel.link({ container, object });
  }
};
