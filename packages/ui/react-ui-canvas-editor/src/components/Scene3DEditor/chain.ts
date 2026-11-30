//
// Copyright 2026 DXOS.org
//

//
// A line drawn click by click with the Line tool, free of any face: what each click draws, the intent that writes it,
// and what a point or a click near a line snaps to and picks, since a line has no area for the pointer to be on.
//

import { type Drawn, type Segment, type Sketch, drawLine, edgeElement, faceElement } from '@dxos/react-ui-canvas/3d';
import { type LayoutIntent, type Scene } from '@dxos/scene';

/**
 * A line being drawn: the points clicked so far, in the layout's coordinates, the last of which the next segment
 * starts from, and what each click after the first made: its edges, and whether the layout has been seen to hold
 * them, which it does not until the click's intent is applied.
 */
export type Chain = { points: Scene.Vec3[]; made: { ids: string[]; landed: boolean }[] };

/** How near two points are and still one, in the layout's units: beyond the rounding of a point read back from text. */
const SAME = 1e-4;

const apart = (first: Scene.Vec3, second: Scene.Vec3): number =>
  Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z);

/**
 * The line being drawn as the layout now has it, to be read each time the layout changes. A click whose edges the
 * layout holds has landed; one that landed and whose edges are all gone was taken back by an undo, and is taken off
 * the line's end, so the next segment starts from the point before. A click not yet landed is left: the layout has
 * not caught up with it.
 */
export const chainNow = (chain: Chain, elements: Readonly<Record<string, unknown>>): Chain => {
  const held = (ids: readonly string[]) => ids.some((id) => elements[id] !== undefined);
  let made = chain.made.map((click) => (!click.landed && held(click.ids) ? { ...click, landed: true } : click));
  while (made.length > 0) {
    const last = made[made.length - 1];
    if (!last.landed || last.ids.length === 0 || held(last.ids)) {
      break;
    }
    made = made.slice(0, -1);
  }
  const same = made.length === chain.made.length && made.every((click, index) => click === chain.made[index]);
  return same ? chain : { points: chain.points.slice(0, made.length + 1), made };
};

/**
 * What a click at `point` does to the line being drawn: what it draws among the `sketch` already there, on the plane
 * `normal` faces, and the line as it goes on. A click on the point the next segment starts from does nothing; one
 * that makes a face ends the line, as closing a loop does in SketchUp.
 */
export const chainClick = ({
  chain,
  sketch,
  point,
  normal,
  nextId,
}: {
  chain: Chain;
  sketch: Sketch;
  point: Scene.Vec3;
  normal: Scene.Vec3;
  nextId: (kind: 'edge' | 'face') => string;
}): { chain?: Chain; drawn?: Drawn } => {
  const from = chain.points[chain.points.length - 1];
  if (apart(from, point) <= SAME) {
    return { chain };
  }
  const drawn = drawLine({ ...sketch, from, to: point, normal, nextId });
  return drawn.faces.created.length > 0
    ? { drawn }
    : {
        drawn,
        chain: {
          points: [...chain.points, point],
          made: [...chain.made, { ids: drawn.created.map(({ id }) => id), landed: false }],
        },
      };
};

/** Gives out names no element of `elements` has, nor any it gave before: `edge-1`, `edge-2`, `face-1`. */
export const namer = (elements: Readonly<Record<string, unknown>>): ((kind: 'edge' | 'face') => string) => {
  const taken = new Set(Object.keys(elements));
  return (kind) => {
    for (let index = 1; ; index++) {
      const id = `${kind}-${index}`;
      if (!taken.has(id)) {
        taken.add(id);
        return id;
      }
    }
  };
};

/**
 * The one intent that writes what a line drew, so one undo takes the whole click back: the edges it cut are written
 * where they now end, the pieces and the line are created, and the faces are ended, renamed and created. An edge
 * that was cut is written anew about its middle, without the turn or the size it had, which its new ends already
 * carry. Undefined when the line drew nothing.
 */
export const drawnIntent = (
  { created, changed, faces }: Drawn,
  elements: Readonly<Record<string, Pick<Scene.Element3D, 'rotation' | 'scale'>>>,
): LayoutIntent | undefined => {
  const cut = changed.flatMap(({ id, from, to }): LayoutIntent[] => {
    const { center, props } = edgeElement(id, from, to);
    const before = elements[id];
    return [
      { kind: 'update', id, path: ['center'], value: center },
      { kind: 'update', id, path: ['props'], value: props },
      ...(['rotation', 'scale'] as const).flatMap((field): LayoutIntent[] =>
        before?.[field] === undefined ? [] : [{ kind: 'update', id, path: [field], value: undefined }],
      ),
    ];
  });
  const intents: LayoutIntent[] = [
    ...cut,
    ...created.map(({ id, from, to }): LayoutIntent => ({ kind: 'create', element: edgeElement(id, from, to) })),
    ...(faces.deleted.length > 0 ? [{ kind: 'delete', ids: faces.deleted } satisfies LayoutIntent] : []),
    ...faces.changed.map(({ id, edges }): LayoutIntent => ({
      kind: 'update',
      id,
      path: ['props'],
      value: faceElement(id, edges).props,
    })),
    ...faces.created.map(({ id, edges }): LayoutIntent => ({ kind: 'create', element: faceElement(id, edges) })),
  ];
  return intents.length === 0 ? undefined : intents.length === 1 ? intents[0] : { kind: 'batch', intents };
};

type Point = { x: number; y: number };

/** How far `point` is from the segment `from`→`to` on screen. */
const offSegment = (point: Point, from: Point, to: Point): number => {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const span = dx * dx + dy * dy;
  const share = span === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - from.x) * dx + (point.y - from.y) * dy) / span));
  return Math.hypot(point.x - (from.x + dx * share), point.y - (from.y + dy * share));
};

/**
 * The edge nearest the pointer, if within `reach` pixels of it: what a click beside a line picks. `segments` are in
 * the world; one with an end behind the camera is left out.
 */
export const lineNear = (
  segments: readonly Segment[],
  pointer: Point,
  toScreen: (point: Scene.Vec3) => Point | undefined,
  reach = 6,
): string | undefined => {
  let best: { id: string; gap: number } | undefined;
  for (const { id, from, to } of segments) {
    const [start, end] = [toScreen(from), toScreen(to)];
    const gap = start && end ? offSegment(pointer, start, end) : Infinity;
    if (gap <= reach && (!best || gap < best.gap)) {
      best = { id, gap };
    }
  }
  return best?.id;
};

/**
 * The point on an edge that a line's point is held on: the place on the edge nearest `point` (the pointer's place on
 * the work plane, in the world), when the pointer is within `reach` pixels of where that shows. `segments` are in the
 * world.
 */
export const onEdge = (
  segments: readonly Segment[],
  point: Scene.Vec3,
  pointer: Point,
  toScreen: (point: Scene.Vec3) => Point | undefined,
  reach: number,
): Scene.Vec3 | undefined => {
  let best: { at: Scene.Vec3; gap: number } | undefined;
  for (const { from, to } of segments) {
    const along = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const span = along.x * along.x + along.y * along.y + along.z * along.z;
    if (!(span > 0)) {
      continue;
    }
    const share = Math.min(
      1,
      Math.max(0, ((point.x - from.x) * along.x + (point.y - from.y) * along.y + (point.z - from.z) * along.z) / span),
    );
    const at = { x: from.x + along.x * share, y: from.y + along.y * share, z: from.z + along.z * share };
    const shown = toScreen(at);
    const gap = shown ? Math.hypot(shown.x - pointer.x, shown.y - pointer.y) : Infinity;
    if (gap <= reach && (!best || gap < best.gap)) {
      best = { at, gap };
    }
  }
  return best?.at;
};

/** Whether `point` lies on one of `segments`, its ends included, within the tolerance points are joined by. */
export const liesOnEdge = (segments: readonly Segment[], point: Scene.Vec3): boolean =>
  segments.some(({ from, to }) => {
    const along = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const span = along.x * along.x + along.y * along.y + along.z * along.z;
    const share =
      span === 0
        ? 0
        : Math.min(
            1,
            Math.max(
              0,
              ((point.x - from.x) * along.x + (point.y - from.y) * along.y + (point.z - from.z) * along.z) / span,
            ),
          );
    return (
      apart(point, { x: from.x + along.x * share, y: from.y + along.y * share, z: from.z + along.z * share }) <= SAME
    );
  });
