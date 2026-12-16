//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import { type Bounds, type Endpoint, type Point, isHullNode, isPointEndpoint, isShapeNode } from '@dxos/scene';

import { type Drag, type DrawScene } from '../../engine/index.ts';
import { type RenderList2D } from '../../model/index.ts';
import {
  type SceneEdit,
  createLink,
  detentOf,
  duplicateSelection,
  hasVertices,
  hullDescendants,
  insertLink,
  insertNode,
  moveIntoHull,
  moveNodes,
  nodeBounds,
  refitPolyline,
  resizeTo,
  topZ,
  updateElement,
} from '../../utils/index.ts';
import { type PointerMachine, PREVIEW_NODE_ID, isLinkDrawn, paramDrop } from './usePointerMachine.ts';

/** The link drawn as a preview during a drag; it never reaches the model. */
const PREVIEW_LINK_ID = 'preview-link';

export type UseGesturePreviewOptions = {
  scene: RenderList2D;
  drag: Drag | undefined;
  draw: DrawScene;
  /** The finest grid level drawn: a link previews once it has gone this far. */
  minor: number;
  /** How near, in scene units, a moved shape must come to where it lands to be held there. */
  detent: number;
} & Pick<PointerMachine, 'createdNode'>;

export type GesturePreview = {
  /** The scene as drawn while the gesture is in flight. */
  displayScene: RenderList2D;
  /** The gesture would be refused by the layout's mode (e.g. an overlap on the lattice). */
  blocked: boolean;
  /** Where a move in flight will land (snapped and constrained), while the nodes follow the pointer. */
  landing?: Bounds[];
  /** The hull a move in flight will put nodes into, highlighted as the drop target. */
  dropHull?: string;
  /** The scene as a move in flight will land it; its links are routed there and stretched to the shapes drawn. */
  landedScene?: RenderList2D;
  /** The bounds a create gesture would land, drawn as a frame whether or not the node itself previews. */
  createFrame: Bounds | undefined;
};

type Preview = {
  displayScene: RenderList2D;
  blocked: boolean;
  /** Where a move in flight will land (snapped and constrained), while the nodes follow the pointer. */
  landing?: Bounds[];
  dropHull?: string;
  landedScene?: RenderList2D;
};

/**
 * What a move in flight draws: the nodes at the offset the snap gave the drag, each held on the axis of where the
 * layout's mode lands it (a lattice cell) while within `detent` of it, so a shape clicks into place and out again
 * rather than jumping there.
 */
export const movePreview = (
  scene: RenderList2D,
  drag: Extract<Drag, { kind: 'move' }>,
  draw: Pick<DrawScene, 'constrain' | 'lattice'>,
  detent: number,
): Preview => {
  // A copy previews beside the originals, which stay; the drop mints the copies' real ids.
  const { ids, copy, into } = drag;
  const moveBy = (delta: Point): SceneEdit => {
    let next = 0;
    const duplicate = copy
      ? duplicateSelection(scene, ids, delta, (prefix) => `${PREVIEW_NODE_ID}-${prefix}-${next++}`)
      : undefined;
    return duplicate
      ? duplicate.edit
      : into
        ? moveIntoHull(ids, delta, into.hull, draw.lattice)
        : moveNodes(ids, delta);
  };
  const edit = moveBy(drag.delta);
  const followed = edit(scene);
  const constrained = draw.constrain ? draw.constrain(edit) : edit;
  const landed = (constrained ?? edit)(scene);
  const moved = copy ? Object.keys(followed.nodes).filter((id) => !scene.nodes[id]) : ids;
  /** Where each moved node lands: the bounding box the drag draws, whether or not the drop is allowed. */
  const landing = moved.flatMap((id) => (landed.nodes[id] ? [nodeBounds(landed.nodes[id])] : []));
  const joins = into?.hull !== undefined && ids.some((id) => landed.nodes[id]?.parent !== scene.nodes[id]?.parent);
  const dropHull = joins ? into?.hull : undefined;
  if (constrained === undefined) {
    return { displayScene: followed, blocked: true, landing };
  }
  const nodes = { ...followed.nodes };
  const all = Object.values(scene.nodes);
  for (const id of moved) {
    const [follow, land] = [followed.nodes[id], landed.nodes[id]];
    if (follow && land) {
      const held = {
        x: detentOf(follow.center.x, land.center.x, detent) === land.center.x,
        y: detentOf(follow.center.y, land.center.y, detent) === land.center.y,
      };
      // A hull's members are held with it, so they sit on their cells and keep their routed links while it is held.
      const carried = copy || !isHullNode(follow) ? [] : hullDescendants(all, id).map((node) => node.id);
      for (const nodeId of [id, ...carried]) {
        const [from, to] = [followed.nodes[nodeId], landed.nodes[nodeId]];
        if (from && to) {
          // Held on both axes it is the landing itself, size included (a lattice may round the span).
          nodes[nodeId] =
            held.x && held.y
              ? to
              : {
                  ...from,
                  center: { x: held.x ? to.center.x : from.center.x, y: held.y ? to.center.y : from.center.y },
                };
        }
      }
    }
  }
  // The box is drawn under the shape as well as away from it: a shape under the pointer hides its own extent, and the
  // frame is what says how much room it will take once it lands.
  return {
    displayScene: { ...followed, nodes },
    blocked: false,
    landing,
    landedScene: landed,
    ...(dropHull ? { dropHull } : {}),
  };
};

/**
 * The edit an adjust handle in flight previews: the one its release will make, so the shape drawn while dragging is
 * the shape that lands. Nothing where the release writes nothing (a press that has not moved, a locked shape).
 */
export const paramPreview = (scene: RenderList2D, drag: Extract<Drag, { kind: 'param' }>): SceneEdit | undefined => {
  const node = scene.nodes[drag.id];
  const params = node && !node.locked && isShapeNode(node) ? paramDrop(drag, node.params) : undefined;
  return params ? updateElement(drag.id, { params }) : undefined;
};

/** What the gesture in flight draws: the scene as it would be once the gesture lands. */
export const useGesturePreview = ({
  scene,
  drag,
  draw,
  minor,
  detent,
  createdNode,
}: UseGesturePreviewOptions): GesturePreview => {
  /** The node a create gesture would land while one is in flight; the ghost and the frame both read it. */
  const createPreview = useMemo(
    () => (drag?.kind === 'create' ? createdNode(drag, PREVIEW_NODE_ID) : undefined),
    [drag, createdNode],
  );

  // Transient drag state is rendered by applying it to a copy, so links re-route while dragging and
  // a link being drawn or re-attached over a drop target looks exactly as it will once dropped. Geometry
  // previews pass through the layout's `constrain`, so a drag shows where the drop will land, and
  // `blocked` says when the drop would be refused (drawn as is, outlined in red).
  const { displayScene, blocked, landing, dropHull, landedScene } = useMemo<Preview>(() => {
    const preview = (edit: SceneEdit) => {
      const constrained = draw.constrain ? draw.constrain(edit) : edit;
      return { displayScene: (constrained ?? edit)(scene), blocked: constrained === undefined };
    };
    if (drag?.kind === 'move') {
      return movePreview(scene, drag, draw, detent);
    }
    if (drag?.kind === 'resize') {
      return preview(resizeTo(drag.id, drag.bounds));
    }
    // A node being created previews as the type's own view inside its frame, whether drawn on the canvas
    // or dragged in from the palette (whose drag carries no image of its own).
    if (drag?.kind === 'create') {
      return createPreview ? preview(insertNode(createPreview)) : { displayScene: scene, blocked: false };
    }
    if (drag?.kind === 'point') {
      return {
        displayScene: updateElement(drag.id, { points: drag.points })(scene),
        blocked: false,
      };
    }
    if (drag?.kind === 'param') {
      const edit = paramPreview(scene, drag);
      return edit ? preview(edit) : { displayScene: scene, blocked: false };
    }
    if (drag?.kind === 'vertex') {
      // Refitted as the release will land it, so the frame and its outline follow the vertex.
      const node = scene.nodes[drag.id];
      // A locked node previews as it is, since the release will not move it.
      const values =
        node && !node.locked && hasVertices(node) ? refitPolyline(node, drag.points, minor, drag.bends) : undefined;
      return {
        displayScene: values ? updateElement(drag.id, values)(scene) : scene,
        blocked: false,
      };
    }
    // A link previews only once it has gone a grid cell, so a click with a link tool draws nothing.
    if (drag?.kind === 'link' && isLinkDrawn(drag, minor) && (drag.target || isPointEndpoint(drag.source))) {
      // A port drag previews once it reaches a target; a free-ended link previews as it will land.
      const link = createLink({
        path: drag.path,
        id: PREVIEW_LINK_ID,
        z: topZ(Object.values(scene.links)),
        source: drag.source,
        target: drag.target ?? { point: drag.to },
      });
      return { displayScene: insertLink(link)(scene), blocked: false };
    }
    if (drag?.kind === 'end') {
      // The link is drawn as it will land: re-attached over a target, free-ended over empty canvas.
      const end: Endpoint = drag.target ?? { point: drag.to };
      return {
        displayScene: updateElement(drag.id, { [drag.end]: end })(scene),
        blocked: false,
      };
    }
    return { displayScene: scene, blocked: false };
  }, [scene, drag, detent, createPreview, draw, minor]);

  /** The bounds a create gesture would land, drawn as a frame whether or not the node itself previews. */
  const createFrame = useMemo(() => {
    const preview = createPreview && displayScene.nodes[createPreview.id];
    return preview ? nodeBounds(preview) : undefined;
  }, [createPreview, displayScene]);

  return { displayScene, blocked, landing, dropHull, landedScene, createFrame };
};
