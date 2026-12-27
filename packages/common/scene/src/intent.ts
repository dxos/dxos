//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { type Bounds, Point, Size, endpointNode } from './element.ts';
import {
  Constraint,
  type Dimension,
  Element2D,
  Element3D,
  GridPitch,
  Lattice,
  LayoutKind,
  type LayoutRecord,
  type LayoutRecord2D,
  type LayoutRecord3D,
  Vec3,
  ViewScale,
} from './Scene.ts';

type Element = Element2D | Element3D;

/**
 * The 2D layout fields a `layout` intent writes (the modes that place its elements, and what the layout is, so one the
 * canvas creates keeps it): a key set to a value sets the field, a key set to `undefined` unsets it, and an absent key
 * leaves it.
 */
export type LayoutPatch = {
  readonly grid?: number;
  readonly lattice?: Lattice;
  readonly constraints?: readonly Constraint[];
  readonly viewScale?: ViewScale;
  readonly kind?: LayoutKind;
  readonly name?: string;
  readonly anonymous?: boolean;
};

export const LayoutPatch: Schema.Codec<LayoutPatch> = Schema.Struct({
  grid: Schema.optional(GridPitch),
  lattice: Schema.optional(Lattice),
  constraints: Schema.optional(Schema.Array(Constraint)),
  viewScale: Schema.optional(ViewScale),
  kind: Schema.optional(LayoutKind),
  name: Schema.optional(Schema.String),
  anonymous: Schema.optional(Schema.Boolean),
});

/** The layout fields a `layout` intent writes, so a store writes every one of them. */
export const LAYOUT_PATCH_FIELDS = [
  'grid',
  'lattice',
  'constraints',
  'viewScale',
  'kind',
  'name',
  'anonymous',
] as const satisfies readonly (keyof LayoutPatch & keyof LayoutRecord2D)[];

/**
 * One edit to a layout: to its elements (geometric intents carry the values of the layout's dimension) or, with
 * `layout`, to its own fields, so a mode's model is written and undone in the same batch as the elements it places.
 */
export type LayoutIntent =
  | { readonly kind: 'create'; readonly element: Element }
  | { readonly kind: 'delete'; readonly ids: readonly string[] }
  | { readonly kind: 'update'; readonly id: string; readonly path: readonly string[]; readonly value?: unknown }
  | { readonly kind: 'reorder'; readonly id: string; readonly order: string }
  | { readonly kind: 'bind'; readonly link: Element }
  | { readonly kind: 'move'; readonly ids: readonly string[]; readonly delta: Point | Vec3 }
  | { readonly kind: 'rotate'; readonly ids: readonly string[]; readonly delta: number | Vec3 }
  | { readonly kind: 'scale'; readonly ids: readonly string[]; readonly factor: Size | Vec3 }
  | {
      readonly kind: 'extrude';
      readonly id: string;
      readonly target: string;
      readonly face: Vec3;
      readonly distance: number;
      /** The region of the face that is pushed or pulled, as a ring of points on it; the whole face when absent. */
      readonly profile?: readonly Vec3[];
    }
  | {
      readonly kind: 'reshape';
      readonly id: string;
      readonly target: string;
      /** The corners of the target that move, where the target stands in the layout. */
      readonly vertices: readonly Vec3[];
      readonly by: Vec3;
    }
  | {
      readonly kind: 'erase';
      readonly id: string;
      readonly target: string;
      /** The outward normal of the face that is no longer drawn; the solid stays closed for what is built over it. */
      readonly face: Vec3;
      /** The region of the face that is erased, as a ring of points on it; the whole face when absent. */
      readonly profile?: readonly Vec3[];
    }
  | { readonly kind: 'join'; readonly id: string; readonly operands: readonly string[] }
  /** A solid bounded by drawn faces that close, or that leave one flat rim open, which a cap then closes. */
  | { readonly kind: 'shell'; readonly id: string; readonly faces: readonly string[] }
  | {
      readonly kind: 'subtract';
      readonly id: string;
      readonly base: string;
      readonly tool: string;
      /** Further shapes cut from the base after `tool`, in order: the base less every one of them. */
      readonly tools?: readonly string[];
    }
  | { readonly kind: 'layout'; readonly patch: LayoutPatch }
  | { readonly kind: 'batch'; readonly intents: readonly LayoutIntent[] };

const ElementSchema = Schema.Union([Element3D, Element2D]);
const ids = Schema.Array(Schema.String);

export const LayoutIntent: Schema.Codec<LayoutIntent> = Schema.Union([
  Schema.Struct({ kind: Schema.Literal('create'), element: ElementSchema }),
  Schema.Struct({ kind: Schema.Literal('delete'), ids }),
  Schema.Struct({
    kind: Schema.Literal('update'),
    id: Schema.String,
    path: Schema.Array(Schema.String),
    value: Schema.optional(Schema.Unknown),
  }),
  Schema.Struct({ kind: Schema.Literal('reorder'), id: Schema.String, order: Schema.String }),
  Schema.Struct({ kind: Schema.Literal('bind'), link: ElementSchema }),
  Schema.Struct({ kind: Schema.Literal('move'), ids, delta: Schema.Union([Vec3, Point]) }),
  Schema.Struct({ kind: Schema.Literal('rotate'), ids, delta: Schema.Union([Schema.Number, Vec3]) }),
  Schema.Struct({ kind: Schema.Literal('scale'), ids, factor: Schema.Union([Vec3, Size]) }),
  Schema.Struct({
    kind: Schema.Literal('extrude'),
    id: Schema.String,
    target: Schema.String,
    face: Vec3,
    distance: Schema.Number,
    profile: Schema.optional(Schema.Array(Vec3)),
  }),
  Schema.Struct({
    kind: Schema.Literal('reshape'),
    id: Schema.String,
    target: Schema.String,
    vertices: Schema.Array(Vec3),
    by: Vec3,
  }),
  Schema.Struct({
    kind: Schema.Literal('erase'),
    id: Schema.String,
    target: Schema.String,
    face: Vec3,
    profile: Schema.optional(Schema.Array(Vec3)),
  }),
  Schema.Struct({ kind: Schema.Literal('join'), id: Schema.String, operands: ids }),
  Schema.Struct({ kind: Schema.Literal('shell'), id: Schema.String, faces: ids }),
  Schema.Struct({
    kind: Schema.Literal('subtract'),
    id: Schema.String,
    base: Schema.String,
    tool: Schema.String,
    tools: Schema.optional(ids),
  }),
  Schema.Struct({ kind: Schema.Literal('layout'), patch: LayoutPatch }),
  Schema.Struct({
    kind: Schema.Literal('batch'),
    intents: Schema.Array(Schema.suspend((): Schema.Codec<LayoutIntent> => LayoutIntent)),
  }),
]);

const isIntent = Schema.is(LayoutIntent);
const isVec3 = Schema.is(Vec3);
const isElement2D = Schema.is(Element2D);
const isElement3D = Schema.is(Element3D);

/** Whether `value` is an intent, and, given the layout's dimension, whether its geometry is that dimension's. */
export const isLayoutIntent = (value: unknown, dim?: Dimension): value is LayoutIntent =>
  isIntent(value) && (dim === undefined || fitsDimension(value, dim));

const fitsDimension = (intent: LayoutIntent, dim: Dimension): boolean => {
  switch (intent.kind) {
    case 'move':
      return isVec3(intent.delta) === (dim === '3d');
    case 'rotate':
      return typeof intent.delta === 'number' ? dim === '2d' : dim === '3d';
    case 'scale':
      return isVec3(intent.factor) === (dim === '3d');
    case 'extrude':
    case 'reshape':
    case 'erase':
    case 'shell':
      return dim === '3d';
    case 'layout':
      return dim === '2d';
    case 'batch':
      return intent.intents.every((inner) => fitsDimension(inner, dim));
    default:
      return true;
  }
};

const round = (value: number): number => Math.round(value * 1000) / 1000 + 0;

/** Finer than `round`: a point of a face's region, which a coarser place would leave a sliver beside. */
const precise = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

/** Sets (or, with no value, unsets) `path` inside `value`, copying each record on the way. */
const setPath = (value: unknown, path: readonly string[], next: unknown): unknown => {
  const record: Record<string, unknown> = typeof value === 'object' && value !== null ? { ...value } : {};
  const [key, ...rest] = path;
  if (key === undefined) {
    return next;
  }
  const inner = rest.length === 0 ? next : setPath(record[key], rest, next);
  if (inner === undefined) {
    delete record[key];
  } else {
    record[key] = inner;
  }
  return record;
};

type Elements<E> = Readonly<Record<string, E>>;

type SolidIntent = Extract<LayoutIntent, { kind: 'extrude' | 'reshape' | 'erase' | 'join' | 'subtract' | 'shell' }>;

/** The elements a solid intent builds from, in operation order. */
const solidIntentInputs = (intent: SolidIntent): string[] => {
  switch (intent.kind) {
    case 'extrude':
    case 'reshape':
    case 'erase':
      return [intent.target];
    case 'join':
      return [...intent.operands];
    case 'shell':
      return [...intent.faces];
    case 'subtract':
      return [intent.base, intent.tool, ...(intent.tools ?? [])];
  }
};

/** The ids a solid's `operands` names, in operation order; none for anything but a list of them. */
export const solidOperands = (operands: unknown): string[] =>
  typeof operands === 'string' ? operands.split(/\s+/).filter(Boolean) : [];

/** The elements a stored solid builds from, as the `solid` element's props name them. */
const solidInputs = (element: Element | undefined): string[] => {
  if (element?.kind !== 'solid') {
    return [];
  }
  const target = element.props?.target;
  return [...solidOperands(element.props?.operands), ...(typeof target === 'string' ? [target] : [])];
};

/**
 * The element a solid is the next step of: the one its extrusion, move or erasure is built over. A join and a cut
 * have none: their operands are other bodies.
 */
const solidTarget = (element: Element | undefined): string | undefined => {
  const target = element?.kind === 'solid' ? element.props?.target : undefined;
  return typeof target === 'string' ? target : undefined;
};

/** Whether `element` is a line scored across a face of one of `targets`, which has no meaning without it. */
const scoredOn = (element: Element, targets: ReadonlySet<string>): boolean => {
  const target = element.kind === 'score' ? element.props?.target : undefined;
  return typeof target === 'string' && targets.has(target);
};

/** A box as a 2D element places one: what a 2D solid measures its operands by. */
export type Placed2D = { readonly center?: Point; readonly size?: Size; readonly rotation?: number };

/**
 * The box a 2D solid's outline is drawn from: the bounds of the operands it is built from, each turned as it stands.
 * A union's is every operand's; a difference's is its base's alone, which what is left of it lies inside. The model
 * frames a new solid by it and the viewport maps the outline from it into the solid's frame, so the two agree
 * without the model knowing any shape's outline. Undefined where an operand it needs has no box.
 */
export const solidBounds2D = (op: unknown, operands: readonly (Placed2D | undefined)[]): Bounds | undefined => {
  const measured = op === 'difference' ? operands.slice(0, 1) : operands;
  const corners = measured.flatMap((operand) => {
    if (!operand?.center || !operand.size) {
      return [undefined];
    }
    const { center, size } = operand;
    const angle = ((operand.rotation ?? 0) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return [-1, 1].flatMap((across) =>
      [-1, 1].map((down) => {
        const [dx, dy] = [(across * size.width) / 2, (down * size.height) / 2];
        return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
      }),
    );
  });
  const placed = corners.flatMap((corner) => (corner ? [corner] : []));
  if (placed.length === 0 || placed.length < corners.length) {
    return undefined;
  }
  const [xs, ys] = [placed.map(({ x }) => x), placed.map(({ y }) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { x: round(left), y: round(top), width: round(Math.max(...xs) - left), height: round(Math.max(...ys) - top) };
};

/**
 * Whether `element` is drawn geometry with no volume (a line scored across a face, a free edge, or a surface between
 * edges), so no solid is built from it.
 */
const isFlat = (element: Element | undefined): boolean =>
  element?.kind === 'score' || element?.kind === 'edge' || element?.kind === 'face';

/** The edges a `face` element names, in order round it; none for any other element. */
export const faceEdges = (element: Element | undefined): string[] => {
  const edges = element?.kind === 'face' ? element.props?.edges : undefined;
  return typeof edges === 'string' ? edges.split(/\s+/).filter(Boolean) : [];
};

/** How near two ends of edges are to be one corner, as the canvas joins drawn edges. */
const WELD = 1e-4;

/** How far a corner of an open rim may stand off the plane of the others for a cap over it to be flat. */
const FLAT = 1e-3;

/**
 * An edge's two ends in its layout's coordinates; undefined for any other element, and for an edge that was turned,
 * which the model has no rotation to place by.
 */
const edgeEnds = (element: Element | undefined): [Vec3, Vec3] | undefined => {
  if (!element || element.kind !== 'edge' || !isElement3D(element)) {
    return undefined;
  }
  const { center, scale, rotation } = element;
  const points = pointsOf(element.props?.along);
  const [first, second] = points;
  if (
    points.length !== 2 ||
    !first ||
    !second ||
    (rotation && (rotation.x !== 0 || rotation.y !== 0 || rotation.z !== 0))
  ) {
    return undefined;
  }
  const place = ({ x, y, z }: Vec3): Vec3 => ({
    x: (center?.x ?? 0) + x * (scale?.x ?? 1),
    y: (center?.y ?? 0) + y * (scale?.y ?? 1),
    z: (center?.z ?? 0) + z * (scale?.z ?? 1),
  });
  return [place(first), place(second)];
};

const near = (left: Vec3, right: Vec3): boolean =>
  Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z) <= WELD;

/** The corners round the one loop `segments` make end to end, in order; undefined where they make none or several. */
const segmentLoop = (segments: readonly [Vec3, Vec3][]): Vec3[] | undefined => {
  const [first, ...rest] = segments;
  if (!first) {
    return undefined;
  }
  const ring = [first[0]];
  let end = first[1];
  const unused = new Set(rest);
  while (unused.size > 0) {
    const next = [...unused].find(([from, to]) => near(from, end) || near(to, end));
    if (!next) {
      return undefined;
    }
    unused.delete(next);
    ring.push(end);
    end = near(next[0], end) ? next[1] : next[0];
  }
  return near(end, first[0]) && ring.length >= 3 ? ring : undefined;
};

/**
 * The corners round the one rim `faces` leave open, in order, where they bound a solid with it capped; none where
 * they close. Undefined where they bound none: a face whose edges no longer meet round it, an edge more than two of
 * them meet at, a rim of several loops or of one that crosses itself, a rim that is not flat, or too few faces to hold
 * any volume.
 */
const shellRim = <E extends Element>(elements: Elements<E>, faces: readonly string[]): Vec3[] | undefined => {
  const uses = new Map<string, number>();
  for (const id of faces) {
    const edges = faceEdges(elements[id]);
    // Edges named in pairs can still be moved apart, and a face they no longer close is not drawn to bound anything.
    const ends = edges.flatMap((edge): [Vec3, Vec3][] => {
      const placed = edgeEnds(elements[edge]);
      return placed ? [placed] : [];
    });
    if (edges.length < 3 || ends.length < edges.length || !segmentLoop(ends)) {
      return undefined;
    }
    edges.forEach((edge) => uses.set(edge, (uses.get(edge) ?? 0) + 1));
  }
  const rim: [Vec3, Vec3][] = [];
  for (const [edge, count] of uses) {
    const ends = edgeEnds(elements[edge]);
    if (!ends || count > 2) {
      return undefined;
    }
    count === 1 && rim.push(ends);
  }
  if (rim.length === 0) {
    return faces.length >= 4 ? [] : undefined;
  }
  const ring = segmentLoop(rim);
  const crosses = ring?.some((corner, index) => ring.slice(index + 1).some((other) => near(corner, other)));
  const [first] = ring ?? [];
  if (!ring || !first || crosses || faces.length < 3) {
    return undefined;
  }
  // Newell's sum is the normal of the plane the ring is nearest, whatever its corners' order.
  const normal = ring.reduce(
    (sum, corner, index) => {
      const next = ring[(index + 1) % ring.length];
      return {
        x: sum.x + (corner.y - next.y) * (corner.z + next.z),
        y: sum.y + (corner.z - next.z) * (corner.x + next.x),
        z: sum.z + (corner.x - next.x) * (corner.y + next.y),
      };
    },
    { x: 0, y: 0, z: 0 },
  );
  const length = Math.hypot(normal.x, normal.y, normal.z);
  const off = (corner: Vec3) =>
    Math.abs(
      ((corner.x - first.x) * normal.x + (corner.y - first.y) * normal.y + (corner.z - first.z) * normal.z) / length,
    );
  return length > 0 && ring.every((corner) => off(corner) <= FLAT) ? ring : undefined;
};

/**
 * Whether drawn `faces` bound a solid a `shell` intent makes: each a face, drawn, named once, and closing but for at
 * most one flat rim. What an editor asks before it offers to make one.
 */
export const closesShell = <E extends Element>(elements: Elements<E>, faces: readonly string[]): boolean =>
  faces.length > 0 &&
  new Set(faces).size === faces.length &&
  faces.every((id) => elements[id]?.kind === 'face' && !elements[id]?.hidden) &&
  shellRim(elements, faces) !== undefined;

/** The edges a shell over `faces` hides with them: theirs that no other face names, which would lose a side. */
const shellEdges = <E extends Element>(elements: Elements<E>, faces: readonly string[]): string[] => {
  const inside = new Set(faces);
  const outside = new Set(
    Object.values(elements)
      .filter((element) => !inside.has(element.id))
      .flatMap(faceEdges),
  );
  return [...new Set(faces.flatMap((id) => faceEdges(elements[id])))].filter((edge) => !outside.has(edge));
};

/** What a stored solid hides: what it builds from, and a shell the edges of its faces too. */
const solidHides = <E extends Element>(element: E | undefined, elements: Elements<E>): string[] => {
  const inputs = solidInputs(element);
  return element?.kind === 'solid' && element.props?.op === 'shell'
    ? [...inputs, ...shellEdges(elements, inputs)]
    : inputs;
};

/** The elements with the solid `intent` makes over its operands, which it hides; undefined when it is refused. */
const reduceSolid = <E extends Element>(
  elements: Elements<E>,
  intent: SolidIntent,
  solid: (intent: SolidIntent, elements: Elements<E>) => E | undefined,
): Elements<E> | undefined => {
  const inputs = solidIntentInputs(intent);
  // A shell is the one solid made of drawn faces, each named once; every other is made of bodies.
  const shell = intent.kind === 'shell';
  const valid =
    elements[intent.id] === undefined &&
    inputs.length > 0 &&
    inputs.every((id) => id !== intent.id && elements[id] !== undefined && (shell || !isFlat(elements[id]))) &&
    (!shell || closesShell(elements, inputs));
  const made = valid ? solid(intent, elements) : undefined;
  if (!made) {
    return undefined;
  }
  // A solid stands for its base operand (the first), so it keeps that operand's look.
  const base = elements[inputs[0]];
  const element = {
    ...made,
    ...(base?.style !== undefined ? { style: base.style } : {}),
    ...(base?.overrides !== undefined ? { overrides: base.overrides } : {}),
  };
  // A solid draws in place of its operands, so they are hidden (and shown again when it is deleted).
  const hidden = shell ? [...inputs, ...shellEdges(elements, inputs)] : inputs;
  return {
    ...elements,
    ...Object.fromEntries(hidden.map((id) => [id, { ...elements[id], hidden: true }])),
    [intent.id]: element,
  };
};

/** The points a solid's prop lists as `x,y,z` triples apart by spaces, as `profile` and `vertices` are stored. */
const pointsOf = (value: unknown): Vec3[] =>
  typeof value === 'string'
    ? value
        .split(/\s+/)
        .filter(Boolean)
        .flatMap((triple) => {
          const [x, y, z, ...rest] = triple.split(',').map(Number);
          return rest.length === 0 && [x, y, z].every((part) => Number.isFinite(part)) ? [{ x, y, z }] : [];
        })
    : [];

const pointsText = (points: readonly Vec3[]): string =>
  points.map(({ x, y, z }) => [x, y, z].map(precise).join(',')).join(' ');

/** How near two corners are to be the same one: finer than any two corners of a solid stand apart. */
const SAME_CORNER = 1e-4;

/**
 * The move a `reshape` goes on with rather than adds to: its target where that is itself a move of exactly these
 * corners (where its own move left them) that stands unmoved and nothing else builds from. The target then takes
 * both moves as one, so dragging the same corners again does not stack a solid per drag.
 */
const mergedReshape = <E extends Element>(
  elements: Elements<E>,
  intent: Extract<LayoutIntent, { kind: 'reshape' }>,
): Element | undefined => {
  const target = elements[intent.target];
  const props = target?.kind === 'solid' ? target.props : undefined;
  const moved = props?.by;
  const before = isVec3(moved) ? moved : undefined;
  if (!target || !props || props.op !== 'move' || !before || target.hidden) {
    return undefined;
  }
  const placed = 'center' in target || 'rotation' in target || 'scale' in target;
  const used = Object.values(elements).some(
    (other) => other.id !== target.id && solidInputs(other).includes(target.id),
  );
  const landed = pointsOf(props.vertices).map((corner) => ({
    x: corner.x + before.x,
    y: corner.y + before.y,
    z: corner.z + before.z,
  }));
  const near = (left: Vec3, right: Vec3) =>
    Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z) <= SAME_CORNER;
  const same =
    landed.length > 0 &&
    landed.length === intent.vertices.length &&
    landed.every((corner) => intent.vertices.some((other) => near(corner, other)));
  if (placed || used || !same) {
    return undefined;
  }
  const by = {
    x: precise(before.x + intent.by.x),
    y: precise(before.y + intent.by.y),
    z: precise(before.z + intent.by.z),
  };
  return { ...target, props: { ...props, by } };
};

/**
 * The element a `reshape` writes: its target where the move goes on with the one the target already is (see
 * `mergedReshape`), else the new solid's `id`. What a host selects once the intent is applied.
 */
export const reshapedId = (layout: LayoutRecord, intent: Extract<LayoutIntent, { kind: 'reshape' }>): string =>
  layout.dim === '3d' && mergedReshape(layout.elements, intent) ? intent.target : intent.id;

/** The structure of intents shared by both dimensions; geometry goes to `geometry`. Undefined when nothing changed. */
const reduce = <E extends Element>(
  elements: Elements<E>,
  intent: LayoutIntent,
  isElement: (value: unknown) => value is E,
  geometry: (element: E, intent: LayoutIntent) => E | undefined,
  solid: (intent: SolidIntent, elements: Elements<E>) => E | undefined,
  arranged = false,
): Elements<E> | undefined => {
  switch (intent.kind) {
    case 'create':
    case 'bind': {
      const element = intent.kind === 'create' ? intent.element : intent.link;
      const bound = [element.source, element.target].every(
        (end) => end === undefined || end.node === undefined || elements[end.node] !== undefined,
      );
      return isElement(element) && bound && elements[element.id] === undefined
        ? { ...elements, [element.id]: element }
        : undefined;
    }
    case 'delete': {
      const gone = new Set(intent.ids.filter((id) => elements[id] !== undefined));
      if (gone.size === 0) {
        return undefined;
      }
      // A solid built over one element is that body a step on, so the steps under it go with it, down to one a solid
      // that stays still builds from: left behind, the step before would be drawn again, as if the delete were an undo.
      for (let grown = true; grown;) {
        grown = false;
        const used = new Set(
          Object.values(elements)
            .filter((element) => !gone.has(element.id))
            .flatMap(solidInputs),
        );
        for (const id of [...gone]) {
          const target = solidTarget(elements[id]);
          if (target !== undefined && elements[target] !== undefined && !gone.has(target) && !used.has(target)) {
            gone.add(target);
            grown = true;
          }
        }
      }
      // A face is the surface between its edges, so it goes with any of them; its edges stay when it alone goes.
      for (const element of Object.values(elements)) {
        if (faceEdges(element).some((edge) => gone.has(edge))) {
          gone.add(element.id);
        }
      }
      const boundTo = (element: E) =>
        [element.source, element.target].some((end) => end && gone.has(endpointNode(end) ?? ''));
      // A deleted join's, cut's or shell's operands are drawn again, unless a solid that stays builds from them.
      const kept = Object.values(elements).filter((element) => !gone.has(element.id));
      const stillUsed = new Set(kept.flatMap((element) => solidHides(element, elements)));
      const shown = new Set(
        [...gone]
          .flatMap((id) => solidHides(elements[id], elements))
          .filter((id) => !stillUsed.has(id) && !gone.has(id)),
      );
      return Object.fromEntries(
        Object.entries(elements).flatMap(([id, element]): [string, E][] => {
          if (gone.has(id) || boundTo(element) || scoredOn(element, gone)) {
            return [];
          }
          const unhidden = shown.has(id) ? setPath(element, ['hidden'], undefined) : element;
          return [[id, isElement(unhidden) ? unhidden : element]];
        }),
      );
    }
    case 'reshape': {
      // A move of no corners builds no solid, so accepting one would hide its target behind nothing.
      if (intent.vertices.length === 0) {
        return undefined;
      }
      const merged = mergedReshape(elements, intent);
      if (merged) {
        return isElement(merged) ? { ...elements, [merged.id]: merged } : undefined;
      }
      return reduceSolid(elements, intent, solid);
    }
    case 'extrude':
    case 'erase':
    case 'join':
    case 'subtract':
    case 'shell':
      return reduceSolid(elements, intent, solid);
    case 'update': {
      const element = elements[intent.id];
      const next = element && setPath(element, intent.path, intent.value);
      return next !== undefined && isElement(next) ? { ...elements, [intent.id]: next } : undefined;
    }
    case 'reorder': {
      const element = elements[intent.id];
      return element ? { ...elements, [intent.id]: { ...element, z: intent.order } } : undefined;
    }
    case 'move':
    case 'rotate':
    case 'scale': {
      // A face has no place of its own: moved, it is its edges that move, each once; turned or resized about each
      // edge's own middle they would come apart, so a face is neither.
      const ids = [
        ...new Set(
          intent.ids.flatMap((id) =>
            elements[id]?.kind === 'face' ? (intent.kind === 'move' ? faceEdges(elements[id]) : []) : [id],
          ),
        ),
      ];
      const changed = ids.flatMap((id): [string, E][] => {
        const element = elements[id];
        const next = element && geometry(element, intent);
        return next ? [[id, next]] : [];
      });
      if (changed.length === 0) {
        return undefined;
      }
      // A person moving an element of an arranged layout placed it, so re-arranging leaves it there.
      return {
        ...elements,
        ...Object.fromEntries(
          changed.map(([id, element]) => [
            id,
            intent.kind === 'move' && arranged ? { ...element, pinned: true } : element,
          ]),
        ),
      };
    }
    case 'layout':
      return undefined;
    case 'batch': {
      let current = elements;
      for (const inner of intent.intents) {
        current = reduce(current, inner, isElement, geometry, solid, arranged) ?? current;
      }
      return current === elements ? undefined : current;
    }
  }
};

const geometry2D = (element: Element2D, intent: LayoutIntent): Element2D | undefined => {
  if (intent.kind === 'move' && element.center && !isVec3(intent.delta)) {
    const { x, y } = intent.delta;
    return { ...element, center: { x: round(element.center.x + x), y: round(element.center.y + y) } };
  }
  if (intent.kind === 'rotate' && typeof intent.delta === 'number') {
    return { ...element, rotation: round((element.rotation ?? 0) + intent.delta) };
  }
  if (intent.kind === 'scale' && element.size && !isVec3(intent.factor)) {
    const { width, height } = intent.factor;
    return {
      ...element,
      size: { width: round(element.size.width * width), height: round(element.size.height * height) },
    };
  }
  return undefined;
};

/** A `solid` element whose operation tree is in `props`, as the `.dx` `solid` statement writes it. */
const solid3D = (intent: SolidIntent): Element3D => {
  switch (intent.kind) {
    case 'join':
      return { id: intent.id, kind: 'solid', props: { op: 'union', operands: intent.operands.join(' ') } };
    case 'shell':
      return { id: intent.id, kind: 'solid', props: { op: 'shell', operands: intent.faces.join(' ') } };
    case 'subtract':
      return {
        id: intent.id,
        kind: 'solid',
        props: { op: 'difference', operands: solidIntentInputs(intent).join(' ') },
      };
    case 'reshape':
      // The corners are one string, as a profile's ring is; the move is as fine as they are, so both land together.
      return {
        id: intent.id,
        kind: 'solid',
        props: {
          op: 'move',
          target: intent.target,
          vertices: pointsText(intent.vertices),
          by: { x: precise(intent.by.x), y: precise(intent.by.y), z: precise(intent.by.z) },
        },
      };
    case 'erase': {
      const profile = intent.profile && intent.profile.length >= 3 ? pointsText(intent.profile) : undefined;
      return {
        id: intent.id,
        kind: 'solid',
        props: { op: 'erase', target: intent.target, face: intent.face, ...(profile !== undefined ? { profile } : {}) },
      };
    }
    case 'extrude': {
      // A ring needs three points to bound a region; props are printed to `.dx` text, so it is a string as `operands` is.
      const profile = intent.profile && intent.profile.length >= 3 ? pointsText(intent.profile) : undefined;
      return {
        id: intent.id,
        kind: 'solid',
        props: {
          op: 'extrude',
          target: intent.target,
          face: intent.face,
          distance: round(intent.distance),
          ...(profile !== undefined ? { profile } : {}),
        },
      };
    }
  }
};

/**
 * A `solid` element over 2D operands, as 3D's is over its own: the operation in `props`, and the box the operands
 * stand in, since a 2D element is placed by its frame. An operand may take its size from the object it places, which
 * a layout alone cannot read: the solid is then made with no frame, and the viewport frames it by the same box as
 * it resolves the operands, so the command never does nothing. It lies where its base does in the stack, or on top
 * of all it joins.
 */
const solid2D = (intent: SolidIntent, elements: Elements<Element2D>): Element2D | undefined => {
  if (intent.kind === 'extrude' || intent.kind === 'reshape' || intent.kind === 'erase' || intent.kind === 'shell') {
    return undefined;
  }
  const inputs = solidIntentInputs(intent);
  const op = intent.kind === 'join' ? 'union' : 'difference';
  const bounds = solidBounds2D(
    op,
    inputs.map((id) => elements[id]),
  );
  const framed = bounds !== undefined && bounds.width > 0 && bounds.height > 0 ? bounds : undefined;
  const base = elements[inputs[0]];
  const orders = (intent.kind === 'join' ? inputs : inputs.slice(0, 1)).flatMap((id) => elements[id]?.z ?? []).sort();
  const z = orders[orders.length - 1];
  return {
    id: intent.id,
    kind: 'solid',
    ...(z !== undefined ? { z } : {}),
    ...(base?.layer !== undefined ? { layer: base.layer } : {}),
    ...(framed
      ? {
          center: { x: round(framed.x + framed.width / 2), y: round(framed.y + framed.height / 2) },
          size: { width: framed.width, height: framed.height },
        }
      : {}),
    props: { op, operands: inputs.join(' ') },
  };
};

const add3 = (left: Vec3, right: Vec3): Vec3 => ({
  x: round(left.x + right.x),
  y: round(left.y + right.y),
  z: round(left.z + right.z),
});

const geometry3D = (element: Element3D, intent: LayoutIntent): Element3D | undefined => {
  // An element with no centre is drawn at the origin, so a move places it at the delta.
  if (intent.kind === 'move' && isVec3(intent.delta)) {
    // The delta is rounded once and added exactly, so every element a move carries (a face's edges) shifts by the
    // same amount and edges that met still meet.
    const { x, y, z } = intent.delta;
    const step = { x: round(x), y: round(y), z: round(z) };
    const center = element.center ?? { x: 0, y: 0, z: 0 };
    return {
      ...element,
      center: { x: precise(center.x + step.x), y: precise(center.y + step.y), z: precise(center.z + step.z) },
    };
  }
  if (intent.kind === 'rotate' && typeof intent.delta !== 'number') {
    return { ...element, rotation: add3(element.rotation ?? { x: 0, y: 0, z: 0 }, intent.delta) };
  }
  if (intent.kind === 'scale' && isVec3(intent.factor)) {
    const scale = element.scale ?? { x: 1, y: 1, z: 1 };
    const { x, y, z } = intent.factor;
    return { ...element, scale: { x: round(scale.x * x), y: round(scale.y * y), z: round(scale.z * z) } };
  }
  return undefined;
};

/** The layout fields `intent` writes, its batches' patches merged in order; undefined when it writes none. */
const patchOf = (intent: LayoutIntent): LayoutPatch | undefined => {
  switch (intent.kind) {
    case 'layout':
      return intent.patch;
    case 'batch':
      return intent.intents.reduce<LayoutPatch | undefined>((merged, inner) => {
        const patch = patchOf(inner);
        return patch ? { ...merged, ...patch } : merged;
      }, undefined);
    default:
      return undefined;
  }
};

/** `layout` with `patch`'s fields written; the same layout when every value is already there. */
const patchLayout = (layout: LayoutRecord2D, patch: LayoutPatch | undefined): LayoutRecord2D => {
  let next = layout;
  for (const key of LAYOUT_PATCH_FIELDS) {
    if (patch && key in patch && !sameElement(next[key], patch[key])) {
      const { [key]: _value, ...rest } = next;
      next = patch[key] === undefined ? rest : { ...rest, [key]: patch[key] };
    }
  }
  return next;
};

/**
 * The layout with `intent` applied; the same layout when it changes nothing (an id that is missing, geometry of the
 * other dimension, layout fields 3D does not have). Pure: the caller writes the result.
 */
export function applyIntent(layout: LayoutRecord2D, intent: LayoutIntent): LayoutRecord2D;
export function applyIntent(layout: LayoutRecord3D, intent: LayoutIntent): LayoutRecord3D;
export function applyIntent(layout: LayoutRecord, intent: LayoutIntent): LayoutRecord;
export function applyIntent(layout: LayoutRecord, intent: LayoutIntent): LayoutRecord {
  if (layout.dim === '2d') {
    const elements = reduce(layout.elements, intent, isElement2D, geometry2D, solid2D, !!layout.arrange);
    return patchLayout(elements ? { ...layout, elements } : layout, patchOf(intent));
  }
  const elements = reduce(layout.elements, intent, isElement3D, geometry3D, solid3D, !!layout.arrange);
  return elements ? { ...layout, elements } : layout;
}

const sameElement = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);

/**
 * One batch that takes a layout's elements from `before` to `after`, in either dimension: deletions, then creations
 * (shapes before links, so a link's ends exist when it is created), then whole-element updates. Writers emit it rather
 * than assigning records, so every write goes through the one intent vocabulary.
 *
 * A link that stays but leaves an element that goes is updated ahead of the deletions: deleting an element takes the
 * links still on it, so re-attached afterwards the link would already be gone (shapes grouped under one element,
 * the links that crossed out of them now ending at it).
 */
export const layoutChanges = <E extends Element>(
  before: { readonly [id: string]: E },
  after: { readonly [id: string]: E },
): LayoutIntent => {
  const removed = Object.keys(before).filter((id) => after[id] === undefined);
  const added = Object.values(after).filter((element) => before[element.id] === undefined);
  const isLink = (element: E) => element.source !== undefined || element.target !== undefined;
  const changed = Object.values(after).filter(
    (element) => before[element.id] !== undefined && !sameElement(before[element.id], element),
  );
  const gone = new Set(removed);
  const leaves = (element: E) =>
    [before[element.id]?.source, before[element.id]?.target].some((end) => end && gone.has(endpointNode(end) ?? ''));
  const update = (element: E) => ({ kind: 'update' as const, id: element.id, path: [], value: element });
  return {
    kind: 'batch',
    intents: [
      ...changed.filter(leaves).map(update),
      ...(removed.length > 0 ? [{ kind: 'delete' as const, ids: removed }] : []),
      ...[...added.filter((element) => !isLink(element)), ...added.filter(isLink)].map((element) => ({
        kind: 'create' as const,
        element,
      })),
      ...changed.filter((element) => !leaves(element)).map(update),
    ],
  };
};
