//
// Copyright 2026 DXOS.org
//

//
// Erasing faces of an opened element: what Delete acts on at each level, and the `erase` intents it writes. Removing
// an edge or a point erases the faces that meet at it, since a solid has no edge or point apart from its faces.
//

import { type Part, type PartSelection } from '@dxos/react-ui-canvas';
import { type LayoutIntent, type Scene } from '@dxos/scene';

import { faceNormal } from './face.ts';
import { type FrameTransform, toLayout } from './frame.ts';
import { type OfferedPart, facesMeeting, partKey } from './parts.ts';

type FacePart = Extract<Part, { part: 'face' }>;

/** What Delete acts on: the selected elements, faces of the opened element, or nothing. */
export type DeleteAction = { kind: 'elements' } | { kind: 'erase'; faces: FacePart[] } | { kind: 'nothing' };

/**
 * What Delete does: with no element opened it removes the selected elements; with one opened it acts on the parts
 * selected of it, the element itself being out of reach until it is closed. It erases the faces among them and, of
 * those the element `offered`, the faces an edge among them lies between and the faces round a point among them;
 * with no part selected, or none that meets a face, it does nothing.
 */
export const deleteAction = (parts: PartSelection | undefined, offered: readonly OfferedPart[] = []): DeleteAction => {
  if (!parts) {
    return { kind: 'elements' };
  }
  const faces: FacePart[] = [];
  const add = (part: Part) => {
    part.part === 'face' && !faces.some((known) => partKey(known) === partKey(part)) && faces.push(part);
  };
  parts.parts.forEach(add);
  facesMeeting(
    offered,
    parts.parts.filter((part) => part.part !== 'face'),
  ).forEach(add);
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
            ...(ring && ring.length >= 3 ? { profile: ring.map((point) => toLayout(transform, point)) } : {}),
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
