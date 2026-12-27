//
// Copyright 2026 DXOS.org
//

import { type Link, type Node, type PolygonNode, type ShapeNode, isPolygonNode, isShapeNode } from '@dxos/scene';

/**
 * `made` with the look of `last`, the element its tool made before: the style class and its own overrides, and a
 * polygon or a parametric shape of the same recipe its parameters (a polygon's sides). Geometry and text are its own.
 */
export const nodeWithLook = (made: Node, last: Node | undefined): Node => {
  if (!last) {
    return made;
  }
  const looked: Node = {
    ...made,
    ...(last.style !== undefined ? { style: last.style } : {}),
    ...(last.overrides !== undefined ? { overrides: last.overrides } : {}),
  };
  if (isShapeNode(looked) && isShapeNode(last) && looked.recipe === last.recipe && last.params !== undefined) {
    const shaped: ShapeNode = { ...looked, params: last.params };
    return shaped;
  }
  if (isPolygonNode(looked) && isPolygonNode(last) && last.params !== undefined) {
    const polygon: PolygonNode = { ...looked, params: last.params };
    return polygon;
  }
  return looked;
};

/** `made` with the style class and overrides of `last`, the link its tool made before. */
export const linkWithLook = (made: Link, last: Link | undefined): Link =>
  last
    ? {
        ...made,
        ...(last.style !== undefined ? { style: last.style } : {}),
        ...(last.overrides !== undefined ? { overrides: last.overrides } : {}),
      }
    : made;

/**
 * The key a made element's look is remembered under: the tool and the kind it landed as, since one tool (Sketch) lands
 * several kinds, each with a look of its own.
 */
export const lookKey = (tool: string, kind: string): string => `${tool}/${kind}`;
