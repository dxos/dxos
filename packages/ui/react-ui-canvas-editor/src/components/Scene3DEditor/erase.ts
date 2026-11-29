//
// Copyright 2026 DXOS.org
//

//
// Erasing faces of an opened element: what Delete acts on at each level, and the `erase` intents it writes.
//

import { type Part, type PartSelection } from '@dxos/react-ui-canvas';
import { type LayoutIntent, type Scene } from '@dxos/scene';

import { faceNormal } from './face.ts';
import { type FrameTransform, toLocal } from './frame.ts';

type FacePart = Extract<Part, { part: 'face' }>;

/** What Delete acts on: the selected elements, the faces selected of the opened element, or nothing. */
export type DeleteAction = { kind: 'elements' } | { kind: 'erase'; faces: FacePart[] } | { kind: 'nothing' };

/**
 * What Delete does: with no element opened it removes the selected elements; with one opened it acts on the parts
 * selected of it, so it erases the faces among them and otherwise does nothing, the element itself being out of reach
 * until it is closed.
 */
export const deleteAction = (parts: PartSelection | undefined): DeleteAction => {
  if (!parts) {
    return { kind: 'elements' };
  }
  const faces = parts.parts.flatMap((part) => (part.part === 'face' ? [part] : []));
  return faces.length > 0 ? { kind: 'erase', faces } : { kind: 'nothing' };
};

/** A face to erase as the world shows it: its outward normal, and its outline where it is not a whole side. */
export type ErasedFace = { normal: Scene.Vec3; ring?: readonly Scene.Vec3[] };

/**
 * The intent that erases `faces` of `target`, in the layout the frame `transform` draws: one `erase` solid a face,
 * each over the one before, as one edit, so one undo brings every face back. `ids` names the solids, one a face; the
 * last is the one left drawn. Undefined for no face.
 */
export const eraseIntent = ({
  ids,
  target,
  faces,
  transform,
}: {
  ids: readonly string[];
  target: string;
  faces: readonly ErasedFace[];
  transform: FrameTransform;
}): LayoutIntent | undefined => {
  const intents = faces.flatMap(({ normal, ring }, index): LayoutIntent[] => {
    const id = ids[index];
    return id === undefined
      ? []
      : [
          {
            kind: 'erase',
            id,
            target: index === 0 ? target : ids[index - 1],
            face: faceNormal(normal),
            ...(ring && ring.length >= 3 ? { profile: ring.map((point) => toLocal(transform, point)) } : {}),
          },
        ];
  });
  return intents.length === 0 ? undefined : intents.length === 1 ? intents[0] : { kind: 'batch', intents };
};

/** `count` ids on `base` that `elements` has none of, in order: `erase-1`, `erase-2`, skipping any taken. */
export const freeIds = (elements: Readonly<Record<string, unknown>>, base: string, count: number): string[] => {
  const ids: string[] = [];
  for (let index = 1; ids.length < count; index++) {
    const id = `${base}-${index}`;
    elements[id] === undefined && ids.push(id);
  }
  return ids;
};
