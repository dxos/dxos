//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';

import {
  type LayoutIntent,
  type Resolved3D,
  type Scene,
  containerOf,
  findLayout,
  isGrouping,
  resolveLayout3D,
} from '@dxos/scene';

import { snapSize, snapTo } from '../utils/index.ts';
import { type Box } from './faces.ts';
import { placePoint, trianglesOf } from './io/index.ts';
import { edgeOf, faceOf } from './sketch.ts';
import { SNAP } from './snap.ts';

const AXES = ['x', 'y', 'z'] as const;
type Axis = (typeof AXES)[number];

const UNIT: Scene.Vec3 = { x: 1, y: 1, z: 1 };
const ZERO: Scene.Vec3 = { x: 0, y: 0, z: 0 };

/** Under this a length is none, and two places are one: what is left of a turn's and the kernel's rounding. */
const EPSILON = 1e-4;

/** Finer than anything drawn, so a product of roundings reads as the grid line it is on. */
const clean = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

const vec3 = (value: (axis: Axis) => number): Scene.Vec3 => ({ x: value('x'), y: value('y'), z: value('z') });

const boxOf = (points: readonly Scene.Vec3[]): Box | undefined =>
  points.length === 0
    ? undefined
    : {
        min: vec3((axis) => points.reduce((low, point) => Math.min(low, point[axis]), Infinity)),
        max: vec3((axis) => points.reduce((high, point) => Math.max(high, point[axis]), -Infinity)),
      };

const cornersOf = ({ min, max }: Box): Scene.Vec3[] => [min, max];

/** The local axis each axis of the layout runs along; undefined unless the element stands square to the grid. */
const squareAxes = (element: Resolved3D): Record<Axis, Axis> | undefined => {
  const turned = { rotation: element.rotation };
  const along = (local: Axis): Axis | undefined => {
    const direction = placePoint(turned, { ...ZERO, [local]: 1 });
    return AXES.find((axis) => Math.abs(Math.abs(direction[axis]) - 1) < EPSILON);
  };
  const [x, y, z] = AXES.map(along);
  if (!x || !y || !z) {
    return undefined;
  }
  const byAxis = new Map<Axis, Axis>([
    [x, 'x'],
    [y, 'y'],
    [z, 'z'],
  ]);
  const [first, second, third] = AXES.map((axis) => byAxis.get(axis));
  return first && second && third ? { x: first, y: second, z: third } : undefined;
};

/** The offset that puts the low corner of `box` on the grid. */
const toGrid = (box: Box, step: number): Scene.Vec3 => vec3((axis) => snapTo(box.min[axis], step) - box.min[axis]);

const isMoved = (offset: Scene.Vec3): boolean => AXES.some((axis) => Math.abs(offset[axis]) > EPSILON);

/**
 * The edit that puts the unlocked elements `ids` of a 3D layout on the grid of `step`, as one undo step; undefined when
 * all of them are on it. A body's low corner goes to a crossing of the grid and its size to the nearest whole number of
 * steps, one at the least. What has no size of its own to change is only moved: a body turned off the grid's axes, a
 * group, and drawn lines and faces, which move together so the corners they share stay joined.
 */
export const snapToGrid3D = (
  document: Scene.SceneDocument,
  layoutId: string,
  ids: readonly string[],
  wasm: ManifoldToplevel,
  step: number = SNAP.move,
): LayoutIntent | undefined => {
  const layout = findLayout(document, layoutId);
  if (layout?.dim !== '3d') {
    return undefined;
  }
  const elements = resolveLayout3D(document, layout);
  const chosen = [...new Set(ids)].flatMap((id) => (elements[id] && !elements[id].locked ? [elements[id]] : []));
  const intents: LayoutIntent[] = [];

  const edges = [
    ...new Set(chosen.flatMap((element) => (element.kind === 'edge' ? [element.id] : (faceOf(element) ?? [])))),
  ].filter((id) => elements[id] && !elements[id].locked);
  const drawn = boxOf(edges.flatMap((id) => edgePoints(elements[id])));
  const shift = drawn && toGrid(drawn, step);
  if (shift && isMoved(shift)) {
    intents.push({ kind: 'move', ids: edges, delta: vec3((axis) => clean(shift[axis])) });
  }

  for (const element of chosen) {
    if (FLAT.has(element.kind)) {
      continue;
    }
    const grouping = isGrouping(containerOf(document, layout, element.id));
    const box = grouping ? groupBox(document, element, wasm, [layout.id]) : elementBox(elements, element.id, wasm);
    if (!box) {
      continue;
    }
    const center = element.center ?? ZERO;
    const scale = element.scale ?? UNIT;
    const square = grouping || element.kind === 'label' ? undefined : squareAxes(element);
    // How much each axis of the layout grows; a side with no length stays flat rather than being given one.
    const growth = vec3((axis) => {
      const size = box.max[axis] - box.min[axis];
      return square && size > EPSILON ? snapSize(size, step, step) / size : 1;
    });
    // The low corner lands on the grid; the body grows about its own centre, which is not always its box's.
    const landed = vec3((axis) => clean(snapTo(box.min[axis], step) - growth[axis] * (box.min[axis] - center[axis])));
    if (isMoved(vec3((axis) => landed[axis] - center[axis]))) {
      intents.push({ kind: 'update', id: element.id, path: ['center'], value: landed });
    }
    if (square && AXES.some((axis) => Math.abs(growth[axis] - 1) > EPSILON)) {
      const sized = { ...scale };
      for (const axis of AXES) {
        sized[square[axis]] = clean(scale[square[axis]] * growth[axis]);
      }
      intents.push({ kind: 'update', id: element.id, path: ['scale'], value: sized });
    }
  }
  return intents.length === 0 ? undefined : { kind: 'batch', intents };
};

/** Kinds with no body of their own to place: a line and a face are moved as their edges, and the rest follow others. */
const FLAT = new Set(['link', 'score', 'edge', 'face']);

/** An edge's two ends in its layout's coordinates. */
const edgePoints = (element: Resolved3D | undefined): Scene.Vec3[] => {
  const ends = element && edgeOf(element);
  return element && ends ? ends.map((point) => placePoint(element, point)) : [];
};

/** The box round one element as it stands in its layout; undefined when it is not placed or cannot be built. */
const elementBox = (
  elements: Readonly<Record<string, Resolved3D>>,
  id: string,
  wasm: ManifoldToplevel,
): Box | undefined => {
  const element = elements[id];
  if (!element) {
    return undefined;
  }
  // A solid's and a mesh's points are where they were drawn; any other body fills the unit cube its scale sizes.
  if (element.kind === 'solid' || element.kind === 'mesh') {
    try {
      const { positions } = trianglesOf(elements, id, wasm);
      const points = Array.from({ length: positions.length / 3 }, (_, index) => ({
        x: positions[index * 3],
        y: positions[index * 3 + 1],
        z: positions[index * 3 + 2],
      }));
      return boxOf(points);
    } catch {
      return undefined;
    }
  }
  if (!element.center) {
    return undefined;
  }
  if (element.kind === 'label') {
    return { min: element.center, max: element.center };
  }
  const sides = [-0.5, 0.5];
  return boxOf(sides.flatMap((x) => sides.flatMap((y) => sides.map((z) => placePoint(element, { x, y, z })))));
};

/** The box round a group's members where the group places them; a layout already on the path is not entered again. */
const groupBox = (
  document: Scene.SceneDocument,
  group: Resolved3D,
  wasm: ManifoldToplevel,
  path: readonly string[],
): Box | undefined => {
  const parts = group.parts === undefined ? undefined : findLayout(document, group.parts);
  if (parts?.dim !== '3d' || path.includes(parts.id)) {
    return undefined;
  }
  const elements = resolveLayout3D(document, parts);
  // A group places its members by its centre and one scale (`renderList`).
  const [offset, scale] = [group.center ?? ZERO, group.scale?.x ?? 1];
  const corners = Object.values(elements)
    .filter((member) => !member.hidden)
    .flatMap((member) => {
      if (member.kind === 'edge') {
        return edgePoints(member);
      }
      const box = isGrouping(containerOf(document, parts, member.id))
        ? groupBox(document, member, wasm, [...path, parts.id])
        : FLAT.has(member.kind)
          ? undefined
          : elementBox(elements, member.id, wasm);
      return box ? cornersOf(box) : [];
    });
  return boxOf(corners.map((point) => vec3((axis) => offset[axis] + point[axis] * scale)));
};
