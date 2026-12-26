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
import { WELD, edgeOf, faceOf } from './sketch.ts';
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
    // By what it has of the other axes: a small turn takes far less from the one it is nearest.
    const [first, ...others] = AXES.filter((axis) => Math.abs(direction[axis]) > EPSILON);
    return others.length === 0 ? first : undefined;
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
 * group, and drawn lines and faces, which move together so the corners they share stay joined, or not at all where one
 * of those corners is a locked line's.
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
  if (shift && isMoved(shift) && !meetsLocked(elements, edges)) {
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

/** Whether any of `edges` shares a corner with a locked edge, from which a move would part it. */
const meetsLocked = (elements: Readonly<Record<string, Resolved3D>>, edges: readonly string[]): boolean => {
  const corners = edges.flatMap((id) => edgePoints(elements[id]));
  return Object.values(elements).some(
    (element) =>
      element.locked &&
      edgePoints(element).some((end) =>
        corners.some((corner) => Math.hypot(corner.x - end.x, corner.y - end.y, corner.z - end.z) <= WELD),
      ),
  );
};

/** The discs a round body is stretched between, by their place along its own y and their radius, at unit size. */
const DISCS: Readonly<Record<string, readonly { y: number; radius: number }[]>> = {
  cylinder: [
    { y: -0.5, radius: 0.5 },
    { y: 0.5, radius: 0.5 },
  ],
  cone: [
    { y: -0.5, radius: 0.5 },
    { y: 0.5, radius: 0 },
  ],
};

const SIDES = [-0.5, 0.5];

/** The corners of the unit bodies that have them: a pyramid's as the renderer draws it, and any other body's a cube's. */
const PYRAMID: readonly Scene.Vec3[] = [
  { x: 0, y: 0.5, z: 0 },
  ...SIDES.flatMap((side) => [
    { x: side, y: -0.5, z: 0 },
    { x: 0, y: -0.5, z: side },
  ]),
];
const CUBE: readonly Scene.Vec3[] = SIDES.flatMap((x) => SIDES.flatMap((y) => SIDES.map((z) => ({ x, y, z }))));

/** The box round a primitive as it is drawn; a round one's is that of its curve, which no turn puts a corner on. */
const primitiveBox = (element: Resolved3D): Box | undefined => {
  const { rotation, scale } = element;
  const along = (local: Axis) => placePoint({ rotation, scale }, { ...ZERO, [local]: 1 });
  const [x, y, z] = [along('x'), along('y'), along('z')];
  const round = (at: Scene.Vec3, reach: (axis: Axis) => number): Scene.Vec3[] => {
    const middle = placePoint(element, at);
    return [vec3((axis) => middle[axis] - reach(axis)), vec3((axis) => middle[axis] + reach(axis))];
  };
  if (element.kind === 'sphere') {
    return boxOf(round(ZERO, (axis) => Math.hypot(x[axis], y[axis], z[axis]) / 2));
  }
  const discs = DISCS[element.kind];
  return boxOf(
    discs
      ? discs.flatMap((disc) => round({ ...ZERO, y: disc.y }, (axis) => disc.radius * Math.hypot(x[axis], z[axis])))
      : (element.kind === 'pyramid' ? PYRAMID : CUBE).map((corner) => placePoint(element, corner)),
  );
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
  // A solid's and a mesh's points are where they were drawn; any other body is a unit one that its scale sizes.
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
  return primitiveBox(element);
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
