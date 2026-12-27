//
// Copyright 2026 DXOS.org
//

import { type Collection, Obj, type Ref } from '@dxos/echo';
import { type Move, moveItems } from '@dxos/react-ui-dnd';

/** Undefined for a ref that has not loaded, which has no section. */
export const getSectionId = (ref: Ref.Unknown): string | undefined =>
  ref.target != null ? Obj.getURI(ref.target) : undefined;

/** Moves a section within the collection; false when it cannot be placed. */
export const moveSection = (collection: Collection.Collection, move: Move): boolean => {
  let moved = false;
  Obj.update(collection, (collection) => {
    moved = moveItems(collection.objects, { getId: getSectionId, move });
  });
  return moved;
};
