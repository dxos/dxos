//
// Copyright 2026 DXOS.org
//

//
// Solids as operation trees (design decision 9): a `solid` element names an operation over other elements of its
// scene, and its geometry is recomputed with Manifold whenever it is drawn. Primitive construction is ported from
// plugin-spacetime's engine (retired in stage 3), with `scale` read as the size rather than spacetime's half-size.
//

import type { Manifold, ManifoldToplevel, Vec3 as ManifoldVec3 } from 'manifold-3d';

import { type Resolved3D, type Scene } from '@dxos/scene';

import { type Erasure, drawnTriangles, placedErasure } from './erase.ts';
import { type Segment, ringNormal } from './loops.ts';
import { checkPierce } from './pierce.ts';
import { type PlaneBasis, faceLoops, planeBasis, ringArea, toPlane, triangulate } from './regions.ts';
import { type MeshData } from './renderer.ts';
import { parsePoints } from './score.ts';
import { WELD, faceOf, loopRing, placedEdge } from './sketch.ts';
import { isRounded } from './style.ts';

/** A layout's elements by id, resolved against its model, which a solid's operands are named among. */
export type Elements3D = Readonly<Record<string, Resolved3D>>;

const UNIT: Scene.Vec3 = { x: 1, y: 1, z: 1 };
const ZERO: Scene.Vec3 = { x: 0, y: 0, z: 0 };
const SEGMENTS = 48;

/** The radius of a rounded cube's corners as a share of its smallest side. */
const ROUNDING = 0.15;

/**
 * How far a region's prism reaches past the face it stands on, as a share of the solid's size (of 1 at the least):
 * enough to join the two through the rounding of a face read back from drawn triangles, and little enough that the
 * lip it leaves where the face's neighbour leans is a sliver, which no face is read from.
 */
const OVERLAP = 1e-5;

/** How near a vertex is to a corner a move names to be that corner, as a share of the solid's size (of 1 at the least). */
const AT_CORNER = 5e-4;

class SolidError extends Error {}

const stringProp = (element: Scene.Element3D, name: string): string | undefined => {
  const value = element.props?.[name];
  return typeof value === 'string' ? value : undefined;
};

const numberProp = (element: Scene.Element3D, name: string): number | undefined => {
  const value = element.props?.[name];
  return typeof value === 'number' ? value : undefined;
};

const vecProp = (element: Scene.Element3D, name: string): Scene.Vec3 | undefined => {
  const value = element.props?.[name];
  return typeof value === 'object' &&
    value !== null &&
    'x' in value &&
    'y' in value &&
    'z' in value &&
    typeof value.x === 'number' &&
    typeof value.y === 'number' &&
    typeof value.z === 'number'
    ? { x: value.x, y: value.y, z: value.z }
    : undefined;
};

/** A ring of points written `x,y,z x,y,z ...`; undefined unless every entry is a point and there are three or more. */
const ringProp = (element: Scene.Element3D, name: string): Scene.Vec3[] | undefined => {
  const points = parsePoints(element.props?.[name]);
  return points && points.length >= 3 ? points : undefined;
};

/** Applies `step` to `solid` and frees the input, since every Manifold operation returns a new WASM object. */
const then = (solid: Manifold, step: (solid: Manifold) => Manifold): Manifold => {
  const next = step(solid);
  solid.delete();
  return next;
};

/** A cube of `size` centred on the origin with its corners rounded: the hull of a sphere at each corner. */
const roundedCube = (wasm: ManifoldToplevel, size: Scene.Vec3): Manifold => {
  const radius = ROUNDING * Math.min(size.x, size.y, size.z);
  const corner = (sign: number, half: number) => sign * Math.max(half - radius, 0);
  const spheres: Manifold[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        spheres.push(
          then(wasm.Manifold.sphere(radius, 16), (sphere) =>
            sphere.translate([corner(sx, size.x / 2), corner(sy, size.y / 2), corner(sz, size.z / 2)]),
          ),
        );
      }
    }
  }
  const hull = wasm.Manifold.hull(spheres);
  spheres.forEach((sphere) => sphere.delete());
  return hull;
};

/** A primitive of the element's kind and size, centred on the origin; Manifold cylinders run along z, so they turn. */
export const primitiveSolid = (wasm: ManifoldToplevel, kind: string, size: Scene.Vec3, rounded = false): Manifold => {
  const { Manifold } = wasm;
  switch (kind) {
    case 'sphere':
      return Manifold.sphere(size.x / 2, SEGMENTS);
    case 'cylinder':
      return then(Manifold.cylinder(size.y, size.x / 2, size.x / 2, SEGMENTS, true), (solid) =>
        solid.rotate([-90, 0, 0]),
      );
    case 'cone':
      return then(Manifold.cylinder(size.y, size.x / 2, 0, SEGMENTS, true), (solid) => solid.rotate([-90, 0, 0]));
    case 'pyramid':
      return then(Manifold.cylinder(size.y, size.x / 2, 0, 4, true), (solid) => solid.rotate([-90, 45, 0]));
    case 'cube':
      return rounded ? roundedCube(wasm, size) : Manifold.cube([size.x, size.y, size.z], true);
    default:
      throw new SolidError(`A solid cannot use a "${kind}".`);
  }
};

/**
 * The points on the plane of each whole side an `erase` or a whole-face `extrude` acts on, by the element's id, in the
 * coordinates its operands are built in: what a whole side's erasure is tied to as later operations change the solid.
 * An erased side keeps its outline too, which tells it from another face that later reaches its plane.
 */
type SidePlanes = Map<string, { at: Scene.Vec3; footprint?: Scene.Vec3[][] }>;

const unitOf = (normal: Scene.Vec3): Scene.Vec3 => {
  const length = Math.hypot(normal.x, normal.y, normal.z) || 1;
  return { x: normal.x / length, y: normal.y / length, z: normal.z / length };
};

/** How far along `unit` the corners of the solid's bounds reach, which is the side an extrusion moves. */
const boundsReach = (solid: Manifold, unit: Scene.Vec3): number => {
  const box = solid.boundingBox();
  return Math.max(
    ...[box.min, box.max].flatMap((low) =>
      [box.min, box.max].flatMap((mid) =>
        [box.min, box.max].map((high) => low[0] * unit.x + mid[1] * unit.y + high[2] * unit.z),
      ),
    ),
  );
};

/** How near a vertex is to the side an extrusion moves to be on it. */
const onSide = (extreme: number): number => 1e-5 * Math.max(1, Math.abs(extreme));

/** The weld `faceLoops` takes for a side's outline, unless the side is narrower than a hundred times it. */
const FOOTPRINT_WELD = 1e-4;

/**
 * The outline of the side of `mesh` facing along `unit` on the plane through `at`, welded at a hundredth of the side's
 * narrowest extent at most so a narrow side keeps its distinct corners; none where no outline is found, so the side
 * is then matched by its plane alone rather than by an empty outline that matches nothing.
 */
const sideFootprint = (mesh: MeshData, unit: Scene.Vec3, at: Scene.Vec3): { footprint?: Scene.Vec3[][] } => {
  const basis = planeBasis(unit);
  if (!basis) {
    return {};
  }
  const level = dot(unit, at);
  const flat = Array.from({ length: mesh.positions.length / 3 }, (_, index) => ({
    x: mesh.positions[index * 3],
    y: mesh.positions[index * 3 + 1],
    z: mesh.positions[index * 3 + 2],
  }))
    .filter((point) => Math.abs(dot(unit, point) - level) <= onSide(level))
    .map((point) => toPlane(basis, point));
  const spans = (['x', 'y'] as const)
    .map((axis) =>
      flat.length > 0
        ? Math.max(...flat.map((point) => point[axis])) - Math.min(...flat.map((point) => point[axis]))
        : 0,
    )
    .filter((span) => span > 0);
  const footprint = faceLoops(mesh, unit, at, Math.min(FOOTPRINT_WELD, ...spans.map((span) => span / 100)));
  return footprint.length > 0 ? { footprint } : {};
};

/** Moves every vertex on the face whose outward normal is `normal` by `distance` along it (spacetime's extrusion). */
const extrude = (solid: Manifold, normal: Scene.Vec3, distance: number): Manifold => {
  const unit = unitOf(normal);
  const along = ([x, y, z]: ManifoldVec3) => x * unit.x + y * unit.y + z * unit.z;
  const extreme = boundsReach(solid, unit);
  const epsilon = onSide(extreme);
  return then(solid, (input) =>
    input.warp((vertex) => {
      if (along(vertex) >= extreme - epsilon) {
        vertex[0] += unit.x * distance;
        vertex[1] += unit.y * distance;
        vertex[2] += unit.z * distance;
      }
    }),
  );
};

/**
 * A prism over `profile`, a ring on the plane through its first point whose axes are `basis`, between the heights
 * `from` and `to` off that plane along its normal.
 */
const prism = (
  wasm: ManifoldToplevel,
  profile: readonly Scene.Vec3[],
  basis: PlaneBasis,
  from: number,
  to: number,
): Manifold => {
  const [origin] = profile;
  // Manifold fills a contour that runs counter-clockwise, and a clockwise one alone is empty.
  const ring = ringArea(profile, basis.normal) < 0 ? [...profile].reverse() : profile;
  const section = new wasm.CrossSection(
    [
      ring.map((point): [number, number] => {
        const flat = toPlane(basis, point, origin);
        return [flat.x, flat.y];
      }),
    ],
    'Positive',
  );
  try {
    const { first, second, normal } = basis;
    // Column-major: the section's x, y and z become the plane's two axes and its normal, from the lower height.
    return then(section.extrude(to - from), (solid) =>
      solid.transform([
        first.x,
        first.y,
        first.z,
        0,
        second.x,
        second.y,
        second.z,
        0,
        normal.x,
        normal.y,
        normal.z,
        0,
        origin.x + normal.x * from,
        origin.y + normal.y * from,
        origin.z + normal.z * from,
        1,
      ]),
    );
  } finally {
    section.delete();
  }
};

/**
 * Pushes the region of a face that `profile` bounds into the solid (`distance < 0`: the solid less a prism that deep)
 * or pulls it out (the solid with a prism that tall), freeing the input. The prism also reaches a little past the face
 * the other way, so a push leaves no sliver of it and a pull is joined through it.
 */
const extrudeRegion = (
  wasm: ManifoldToplevel,
  solid: Manifold,
  profile: readonly Scene.Vec3[],
  basis: PlaneBasis,
  distance: number,
): Manifold => {
  if (!Number.isFinite(distance) || distance === 0) {
    return solid;
  }
  let tool: Manifold | undefined;
  try {
    const box = solid.boundingBox();
    const overlap = OVERLAP * Math.max(1, ...box.max.map((high, axis) => high - box.min[axis]));
    tool =
      distance < 0 ? prism(wasm, profile, basis, distance, overlap) : prism(wasm, profile, basis, -overlap, distance);
    return distance < 0 ? solid.subtract(tool) : solid.add(tool);
  } finally {
    tool?.delete();
    solid.delete();
  }
};

/** A vertex's place exactly, so vertices that share one are moved together. */
const placeKey = ([x, y, z]: ManifoldVec3): string => `${x},${y},${z}`;

/** Each distinct place a vertex of `solid` stands at, by its key. */
const vertexPlaces = (solid: Manifold): Map<string, Scene.Vec3> => {
  const places = new Map<string, Scene.Vec3>();
  // A warp is the only reader that hands back the vertices as the moving warp will see them, unrounded.
  const probe = solid.warp((vertex) => {
    places.set(placeKey(vertex), { x: vertex[0], y: vertex[1], z: vertex[2] });
  });
  try {
    // Read, so the vertices have been walked whether or not the warp waits to be asked.
    probe.volume();
  } finally {
    probe.delete();
  }
  return places;
};

/**
 * The key of the place each of `corners` names: the nearest within `reach` that no nearer corner took, so corners closer
 * together than `reach` still name a place each. Undefined for a corner no free place is near.
 */
const cornersMatched = (
  places: ReadonlyMap<string, Scene.Vec3>,
  corners: readonly Scene.Vec3[],
  reach: number,
): (string | undefined)[] => {
  const pairs = corners
    .flatMap((corner, index) =>
      [...places].flatMap(([key, place]) => {
        const distance = apart(corner, place);
        return distance <= reach ? [{ index, key, distance }] : [];
      }),
    )
    .sort((left, right) => left.distance - right.distance);
  const matched: (string | undefined)[] = corners.map(() => undefined);
  const taken = new Set<string>();
  for (const { index, key } of pairs) {
    if (matched[index] === undefined && !taken.has(key)) {
      matched[index] = key;
      taken.add(key);
    }
  }
  return matched;
};

/**
 * Moves the vertices of `solid` that stand at `corners` by `by`, freeing the input: a point is one corner, an edge two
 * and a face its ring, and the faces about them follow. A face one of whose corners leaves its plane folds along
 * whichever of its diagonals the solid's triangles already run. Throws where a corner is no vertex of the solid, which
 * a change to what the move is built over leaves behind, and where the move turns the solid inside out or pushes a
 * part of it through another.
 */
const moveCorners = (solid: Manifold, corners: readonly Scene.Vec3[], by: Scene.Vec3, id: string): Manifold => {
  let moved: Manifold | undefined;
  try {
    const box = solid.boundingBox();
    const reach = AT_CORNER * Math.max(1, ...box.max.map((high, axis) => high - box.min[axis]));
    // A corner named twice is one corner, not two that must find a vertex each.
    const named = corners.filter((corner, index) => corners.findIndex((other) => apart(other, corner) === 0) === index);
    const places = cornersMatched(vertexPlaces(solid), named, reach);
    const missing = named.find((_, index) => places[index] === undefined);
    if (missing) {
      throw new SolidError(
        `Solid "${id}" moves a corner its target has none at: ${missing.x},${missing.y},${missing.z}.`,
      );
    }
    const chosen = new Set(places);
    moved = solid.warp((vertex) => {
      if (chosen.has(placeKey(vertex))) {
        vertex[0] += by.x;
        vertex[1] += by.y;
        vertex[2] += by.z;
      }
    });
    const volume = moved.volume();
    const check = moved.isEmpty() || !(volume > 0) ? 'pierced' : checkPierce(toMeshData(moved));
    if (check === 'pierced') {
      throw new SolidError(`Solid "${id}" moves its corners through the solid.`);
    }
    // A check that gave up proves nothing, so the move is refused, but not as one shown to cross.
    if (check === 'unchecked') {
      throw new SolidError(`Solid "${id}" has too many faces to check that its moved corners stay outside the solid.`);
    }
    const result = moved;
    moved = undefined;
    return result;
  } finally {
    moved?.delete();
    solid.delete();
  }
};

const dot = (left: Scene.Vec3, right: Scene.Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;

const apart = (first: Scene.Vec3, second: Scene.Vec3): number =>
  Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z);

/** The corners round a drawn face as its edges stand, hidden or not: a shell over the face hides them. */
const faceRing = (elements: Elements3D, id: string): Scene.Vec3[] | undefined => {
  const element = elements[id];
  const edges = element && faceOf(element);
  if (!edges) {
    return undefined;
  }
  const segments = new Map(
    edges.flatMap((edge): [string, Segment][] => {
      const ends = elements[edge] && placedEdge(elements[edge]);
      return ends ? [[edge, { id: edge, from: ends[0], to: ends[1] }]] : [];
    }),
  );
  return loopRing(edges, segments);
};

type Triangle = [number, number, number];

/** Whether `triangle` runs from corner `from` to corner `to`, as it is wound. */
const runs = (triangle: Triangle, from: number, to: number): boolean =>
  triangle.some((corner, index) => corner === from && triangle[(index + 1) % 3] === to);

const sideKey = (first: number, second: number): string =>
  first < second ? `${first} ${second}` : `${second} ${first}`;

/** The corners round the one loop `sides` make, in order; undefined where they make several, or one that branches. */
const sideLoop = (sides: readonly [number, number][]): number[] | undefined => {
  const [first, ...rest] = sides;
  if (!first) {
    return undefined;
  }
  const ring = [first[0]];
  let end = first[1];
  const unused = new Set(rest);
  while (unused.size > 0) {
    const next = [...unused].find(([from, to]) => from === end || to === end);
    if (!next) {
      return undefined;
    }
    unused.delete(next);
    ring.push(end);
    end = next[0] === end ? next[1] : next[0];
  }
  return end === first[0] && new Set(ring).size === ring.length && ring.length >= 3 ? ring : undefined;
};

/**
 * Turns `triangles` so that each pair on a side runs it opposite ways, as a closed surface's do, then each separate
 * surface outward (Manifold's counter-clockwise front) by the sign of the volume it bounds, or inward where it lies
 * inside an odd number of the others, as a cavity's does. Throws where a side is not two triangles' or no one way
 * round fits them all.
 */
const orient = (triangles: Triangle[], points: readonly Scene.Vec3[], id: string): Triangle[] => {
  const across = new Map<string, number[]>();
  triangles.forEach((triangle, index) =>
    triangle.forEach((corner, at) => {
      const key = sideKey(corner, triangle[(at + 1) % 3]);
      across.set(key, [...(across.get(key) ?? []), index]);
    }),
  );
  if ([...across.values()].some((sharing) => sharing.length !== 2)) {
    throw new SolidError(`Solid "${id}" is not closed: its faces leave a gap or meet three at a side.`);
  }
  const turned: (Triangle | undefined)[] = triangles.map(() => undefined);
  const surfaces: number[][] = [];
  for (let start = 0; start < triangles.length; start++) {
    if (turned[start]) {
      continue;
    }
    turned[start] = triangles[start];
    const queue = [start];
    const surface: number[] = [];
    surfaces.push(surface);
    for (let index = queue.shift(); index !== undefined; index = queue.shift()) {
      surface.push(index);
      const triangle = turned[index];
      for (const [at, from] of (triangle ?? []).entries()) {
        const to = triangle?.[(at + 1) % 3] ?? from;
        const other = across.get(sideKey(from, to))?.find((neighbour) => neighbour !== index);
        if (other === undefined) {
          continue;
        }
        const seen = turned[other];
        const [a, b, c] = triangles[other];
        // The neighbour runs this side the other way, so a surface is one way round across it.
        const wanted: Triangle = runs(triangles[other], from, to) ? [a, c, b] : [a, b, c];
        if (seen === undefined) {
          turned[other] = wanted;
          queue.push(other);
        } else if (runs(seen, from, to)) {
          throw new SolidError(`Solid "${id}" has no inside: its faces cannot all face one way.`);
        }
      }
    }
  }
  const woundOf = (surface: readonly number[]): Triangle[] =>
    surface.flatMap((index) => {
      const triangle = turned[index];
      return triangle ? [triangle] : [];
    });
  const volumeOf = (wound: readonly Triangle[]): number =>
    wound.reduce((sum, [first, second, third]) => {
      const [one, two, three] = [points[first], points[second], points[third]];
      return (
        sum +
        one.x * (two.y * three.z - two.z * three.y) -
        one.y * (two.x * three.z - two.z * three.x) +
        one.z * (two.x * three.y - two.y * three.x)
      );
    }, 0);
  const flipped = (wound: readonly Triangle[]): Triangle[] =>
    wound.map(([first, second, third]) => [first, third, second]);
  // Each surface outward on its own, so two whose windings disagree do not cancel each other's volume.
  const outward = surfaces.map((surface) => {
    const wound = woundOf(surface);
    return volumeOf(wound) < 0 ? flipped(wound) : wound;
  });
  /** How many times the outward surface `wound` wraps round `point`: one inside it, none outside. */
  const wraps = (wound: readonly Triangle[], point: Scene.Vec3): number =>
    wound.reduce((sum, triangle) => {
      const [one, two, three] = triangle.map((corner) => ({
        x: points[corner].x - point.x,
        y: points[corner].y - point.y,
        z: points[corner].z - point.z,
      }));
      const [lengthOne, lengthTwo, lengthThree] = [one, two, three].map(({ x, y, z }) => Math.hypot(x, y, z));
      const along = (left: Scene.Vec3, right: Scene.Vec3) => left.x * right.x + left.y * right.y + left.z * right.z;
      const volume =
        one.x * (two.y * three.z - two.z * three.y) -
        one.y * (two.x * three.z - two.z * three.x) +
        one.z * (two.x * three.y - two.y * three.x);
      const spread =
        lengthOne * lengthTwo * lengthThree +
        along(one, two) * lengthThree +
        along(two, three) * lengthOne +
        along(three, one) * lengthTwo;
      // The solid angle the triangle covers seen from the point (Van Oosterom and Strackee), over a whole sphere's.
      return sum + (2 * Math.atan2(volume, spread)) / (4 * Math.PI);
    }, 0);
  const wound = outward.flatMap((surface, index) => {
    const [first, second, third] = surface[0].map((corner) => points[corner]);
    const middle = {
      x: (first.x + second.x + third.x) / 3,
      y: (first.y + second.y + third.y) / 3,
      z: (first.z + second.z + third.z) / 3,
    };
    const around = outward.filter((other, at) => at !== index && Math.abs(wraps(other, middle)) > 0.5).length;
    return around % 2 === 1 ? flipped(surface) : surface;
  });
  if (!(volumeOf(wound) > 0)) {
    throw new SolidError(`Solid "${id}" is empty.`);
  }
  return wound;
};

/**
 * A solid bounded by drawn `faces` (SketchUp's making a group of a closed surface): their triangles over corners
 * welded where edges meet, the one rim they leave open capped flat, all turned outward. Throws where they bound none.
 */
const shell = (wasm: ManifoldToplevel, elements: Elements3D, faces: readonly string[], id: string): Manifold => {
  const points: Scene.Vec3[] = [];
  const weld = (point: Scene.Vec3): number => {
    const found = points.findIndex((other) => apart(other, point) <= WELD);
    return found >= 0 ? found : points.push(point) - 1;
  };
  const triangles: Triangle[] = [];
  const fill = (ring: readonly Scene.Vec3[], name: string) => {
    const normal = ringNormal(ring);
    const corners = normal ? triangulate(ring, normal) : [];
    if (corners.length === 0) {
      throw new SolidError(`Solid "${id}" has a face that is not flat: ${name}.`);
    }
    const welded = ring.map(weld);
    for (let offset = 0; offset + 2 < corners.length; offset += 3) {
      triangles.push([welded[corners[offset]], welded[corners[offset + 1]], welded[corners[offset + 2]]]);
    }
  };
  for (const face of faces) {
    const ring = faceRing(elements, face);
    if (!ring) {
      throw new SolidError(`Solid "${id}" has a face whose edges do not close: ${face}.`);
    }
    fill(ring, face);
  }
  const uses = new Map<string, number>();
  triangles.forEach((triangle) =>
    triangle.forEach((corner, at) => {
      const key = sideKey(corner, triangle[(at + 1) % 3]);
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }),
  );
  const open = [...uses].flatMap(([key, count]): [number, number][] => {
    const [from, to] = key.split(' ').map(Number);
    return count === 1 ? [[from, to]] : [];
  });
  if (open.length > 0) {
    const rim = sideLoop(open);
    if (!rim) {
      throw new SolidError(`Solid "${id}" is not closed: its faces leave more than one rim open.`);
    }
    fill(
      rim.map((corner) => points[corner]),
      'its cap',
    );
  }
  const wound = orient(triangles, points, id);
  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(points.flatMap(({ x, y, z }) => [x, y, z])),
    triVerts: Uint32Array.from(wound.flat()),
  });
  try {
    return new wasm.Manifold(mesh);
  } catch {
    throw new SolidError(`Solid "${id}" is not closed.`);
  }
};

/**
 * A solid as its own element stands: resized, turned, then moved about its layout's origin, which is how its item draws
 * it. Frees the input.
 */
const placed = (solid: Manifold, element: Resolved3D): Manifold => {
  const { scale, rotation, center } = element;
  const steps: ((solid: Manifold) => Manifold)[] = [
    ...(scale ? [(input: Manifold) => input.scale([scale.x, scale.y, scale.z])] : []),
    ...(rotation ? [(input: Manifold) => input.rotate([rotation.x, rotation.y, rotation.z])] : []),
    ...(center ? [(input: Manifold) => input.translate([center.x, center.y, center.z])] : []),
  ];
  return steps.reduce(then, solid);
};

/**
 * Builds an element as a solid in its scene's coordinates; `path` guards against a solid that names itself. A solid
 * another builds from is built where it stands; the one asked for is left unplaced, since its item places it.
 */
const build = (
  elements: Elements3D,
  id: string,
  wasm: ManifoldToplevel,
  path: readonly string[],
  planes: SidePlanes = new Map(),
): Manifold => {
  const solid = operate(elements, id, wasm, path, planes);
  return path.length > 0 && elements[id]?.kind === 'solid' ? placed(solid, elements[id]) : solid;
};

/** An element's solid before its own placing: a primitive where it stands, or a solid's operation over its operands. */
const operate = (
  elements: Elements3D,
  id: string,
  wasm: ManifoldToplevel,
  path: readonly string[],
  planes: SidePlanes,
): Manifold => {
  const element = elements[id];
  if (!element) {
    throw new SolidError(`Operand "${id}" is missing.`);
  }
  if (path.includes(id)) {
    throw new SolidError(`Solid "${id}" uses itself.`);
  }
  const position = element.center ?? ZERO;
  if (element.kind !== 'solid') {
    const rotation = element.rotation ?? ZERO;
    return then(
      then(primitiveSolid(wasm, element.kind, element.scale ?? UNIT, isRounded(element.overrides)), (solid) =>
        solid.rotate([rotation.x, rotation.y, rotation.z]),
      ),
      (solid) => solid.translate([position.x, position.y, position.z]),
    );
  }
  const next = [...path, id];
  const op = stringProp(element, 'op');
  switch (op) {
    case 'union':
    case 'difference': {
      const operands = (stringProp(element, 'operands') ?? '').split(/\s+/).filter(Boolean);
      if (operands.length === 0) {
        throw new SolidError(`Solid "${id}" has no operands.`);
      }
      const solids: Manifold[] = [];
      try {
        for (const operand of operands) {
          solids.push(build(elements, operand, wasm, next, planes));
        }
      } catch (error) {
        solids.forEach((solid) => solid.delete());
        throw error;
      }
      const [first, ...rest] = solids;
      return rest.reduce((result, solid) => {
        const combined = op === 'union' ? result.add(solid) : result.subtract(solid);
        result.delete();
        solid.delete();
        return combined;
      }, first);
    }
    case 'extrude': {
      const target = stringProp(element, 'target');
      const face = vecProp(element, 'face');
      if (!target || !face) {
        throw new SolidError(`Solid "${id}" needs a target and a face to extrude.`);
      }
      const distance = numberProp(element, 'distance') ?? 0;
      const profile = ringProp(element, 'profile');
      const basis = profile && planeBasis(face);
      const solid = build(elements, target, wasm, next, planes);
      if (profile && basis) {
        return extrudeRegion(wasm, solid, profile, basis, distance);
      }
      const unit = unitOf(face);
      const extreme = boundsReach(solid, unit);
      planes.set(id, { at: { x: unit.x * extreme, y: unit.y * extreme, z: unit.z * extreme } });
      return extrude(solid, face, distance);
    }
    case 'move': {
      const target = stringProp(element, 'target');
      const corners = parsePoints(element.props?.vertices);
      const by = vecProp(element, 'by');
      if (!target || !corners || corners.length === 0 || !by) {
        throw new SolidError(`Solid "${id}" needs a target, vertices and how far they move.`);
      }
      return moveCorners(build(elements, target, wasm, next, planes), corners, by, id);
    }
    case 'shell': {
      const faces = (stringProp(element, 'operands') ?? '').split(/\s+/).filter(Boolean);
      if (faces.length === 0) {
        throw new SolidError(`Solid "${id}" has no faces.`);
      }
      return shell(wasm, elements, faces, id);
    }
    case 'erase': {
      const target = stringProp(element, 'target');
      const face = vecProp(element, 'face');
      if (!target || !face) {
        throw new SolidError(`Solid "${id}" needs a target and a face to erase.`);
      }
      // The face is only not drawn (see `erasuresOf`): what is built over this solid has it whole.
      const solid = build(elements, target, wasm, next, planes);
      if (!ringProp(element, 'profile')) {
        const unit = unitOf(face);
        const { vertProperties, numProp } = solid.getMesh();
        let level = -Infinity;
        for (let offset = 0; offset + 2 < vertProperties.length; offset += numProp) {
          level = Math.max(
            level,
            vertProperties[offset] * unit.x + vertProperties[offset + 1] * unit.y + vertProperties[offset + 2] * unit.z,
          );
        }
        if (Number.isFinite(level)) {
          const at = { x: unit.x * level, y: unit.y * level, z: unit.z * level };
          planes.set(id, { at, ...sideFootprint(toMeshData(solid), unit, at) });
        }
      }
      return solid;
    }
    default:
      throw new SolidError(`Solid "${id}" has no operation "${op ?? ''}".`);
  }
};

/** The operations that build over one solid, through which that solid's erased faces carry. */
const OVER_ONE: ReadonlySet<string> = new Set(['extrude', 'move', 'erase']);

/**
 * The faces erased from the solid `id`, in the coordinates `build` gives it: its own, where it is an `erase`, and those
 * of the solid it is built over, each where that solid stands. A face is named by where it is, so one a later operation
 * moved is still listed and matches nothing; a union or a difference lists none, since what they build is closed.
 */
const erasuresOf = (elements: Elements3D, id: string, path: readonly string[], planes: SidePlanes): Erasure[] => {
  const element = elements[id];
  const op = element?.kind === 'solid' ? stringProp(element, 'op') : undefined;
  const target = element && stringProp(element, 'target');
  if (!element || !op || !target || !OVER_ONE.has(op) || path.includes(id)) {
    return [];
  }
  const under = elements[target];
  // A solid another builds from is built where it stands (see `build`), and so are the faces erased from it.
  const placed = erasuresOf(elements, target, [...path, id], planes).map((erasure) =>
    under?.kind === 'solid' ? placedErasure(erasure, under) : erasure,
  );
  const profile = ringProp(element, 'profile');
  const side = planes.get(id);
  const pushed = op === 'extrude' && !profile ? vecProp(element, 'face') : undefined;
  // A whole side an extrusion moves takes its erasure with it, as the side it erased still is.
  const carried = placed.map((erasure) => {
    const { at } = erasure;
    if (!pushed || !side || !at || erasure.profile) {
      return erasure;
    }
    const unit = unitOf(pushed);
    const level = dot(unit, side.at);
    if (dot(unitOf(erasure.face), unit) < 1 - 1e-6 || Math.abs(dot(unit, at) - level) > onSide(level)) {
      return erasure;
    }
    const distance = numberProp(element, 'distance') ?? 0;
    const shift = (point: Scene.Vec3): Scene.Vec3 => ({
      x: point.x + unit.x * distance,
      y: point.y + unit.y * distance,
      z: point.z + unit.z * distance,
    });
    return {
      ...erasure,
      at: shift(at),
      ...(erasure.footprint ? { footprint: erasure.footprint.map((ring) => ring.map(shift)) } : {}),
    };
  });
  const face = op === 'erase' ? vecProp(element, 'face') : undefined;
  return face ? [...carried, { face, ...(profile ? { profile } : side ? side : {}) }] : carried;
};

/** An element as a Manifold solid in its layout's coordinates; the caller deletes it. Throws when it cannot be built. */
export const solidManifold = (elements: Elements3D, id: string, wasm: ManifoldToplevel): Manifold =>
  build(elements, id, wasm, []);

/** A Manifold's triangles in Babylon's left-handed winding. */
export const toMeshData = (solid: Manifold): MeshData => {
  const mesh = solid.getMesh();
  const stride = mesh.numProp;
  const count = mesh.vertProperties.length / stride;
  const positions = new Float32Array(count * 3);
  for (let vertex = 0; vertex < count; vertex++) {
    positions[vertex * 3] = mesh.vertProperties[vertex * stride];
    positions[vertex * 3 + 1] = mesh.vertProperties[vertex * stride + 1];
    positions[vertex * 3 + 2] = mesh.vertProperties[vertex * stride + 2];
  }
  const indices = new Uint32Array(mesh.triVerts.length);
  for (let corner = 0; corner < indices.length; corner += 3) {
    indices[corner] = mesh.triVerts[corner];
    indices[corner + 1] = mesh.triVerts[corner + 2];
    indices[corner + 2] = mesh.triVerts[corner + 1];
  }
  return { positions, indices };
};

/**
 * A solid element's triangles in its scene's coordinates, with those drawn where a face of it is erased
 * (`MeshData.drawn`), or why it cannot be built (Review Focus 4).
 */
export const evaluateSolid = (
  elements: Elements3D,
  id: string,
  wasm: ManifoldToplevel,
): { mesh: MeshData } | { error: string } => {
  try {
    const planes: SidePlanes = new Map();
    const solid = build(elements, id, wasm, [], planes);
    try {
      // An operand of size 0, or a difference that removes everything, builds a valid solid with nothing in it.
      if (solid.isEmpty()) {
        return { error: `Solid "${id}" is empty.` };
      }
      const mesh = toMeshData(solid);
      const drawn = drawnTriangles(wasm, mesh, erasuresOf(elements, id, [], planes));
      return { mesh: drawn ? { ...mesh, drawn } : mesh };
    } finally {
      solid.delete();
    }
  } catch (error) {
    // Any failure, a WASM abort included, draws the operands instead rather than unmounting the view.
    return { error: error instanceof Error ? error.message : String(error) };
  }
};

/** The elements a solid is built from, itself included, so equal trees can share one result. */
export const solidKey = (elements: Elements3D, id: string): string => {
  const seen = new Set<string>();
  const visit = (name: string) => {
    const element = elements[name];
    if (!element || seen.has(name)) {
      return;
    }
    seen.add(name);
    // A face's edges are what a shell over it is read from, so moving one rebuilds the shell.
    [
      ...(stringProp(element, 'operands') ?? '').split(/\s+/),
      stringProp(element, 'target') ?? '',
      ...(faceOf(element) ?? []),
    ].forEach(visit);
  };
  visit(id);
  return JSON.stringify([...seen].sort().map((name) => elements[name]));
};

/** The volume of a solid element, for checks; NaN when it cannot be built. */
export const solidVolume = (elements: Elements3D, id: string, wasm: ManifoldToplevel): number => {
  try {
    const solid = build(elements, id, wasm, []);
    const volume = solid.volume();
    solid.delete();
    return volume;
  } catch {
    return Number.NaN;
  }
};

const concat = (meshes: readonly MeshData[]): MeshData => {
  const positions = new Float32Array(meshes.reduce((total, mesh) => total + mesh.positions.length, 0));
  const indices = new Uint32Array(meshes.reduce((total, mesh) => total + mesh.indices.length, 0));
  let vertexOffset = 0;
  let positionOffset = 0;
  let indexOffset = 0;
  for (const mesh of meshes) {
    positions.set(mesh.positions, positionOffset);
    indices.set(
      mesh.indices.map((index) => index + vertexOffset),
      indexOffset,
    );
    positionOffset += mesh.positions.length;
    indexOffset += mesh.indices.length;
    vertexOffset += mesh.positions.length / 3;
  }
  return { positions, indices };
};

/** The triangles of drawn `faces` as their edges stand, wound both ways: a shell that does not close has no outside. */
const sheetsMesh = (elements: Elements3D, faces: readonly string[]): MeshData | undefined => {
  const positions: number[] = [];
  for (const face of faces) {
    const ring = faceRing(elements, face);
    const normal = ring && ringNormal(ring);
    const corners = ring && normal ? triangulate(ring, normal) : [];
    for (let offset = 0; ring && offset + 2 < corners.length; offset += 3) {
      const [a, b, c] = [ring[corners[offset]], ring[corners[offset + 1]], ring[corners[offset + 2]]];
      for (const { x, y, z } of [a, b, c, a, c, b]) {
        positions.push(x, y, z);
      }
    }
  }
  return positions.length > 0
    ? {
        positions: new Float32Array(positions),
        indices: Uint32Array.from({ length: positions.length / 3 }, (_, index) => index),
      }
    : undefined;
};

/** What a solid that cannot be built draws instead: its operands that do exist, each as itself (Review Focus 4). */
export const fallbackMesh = (elements: Elements3D, id: string, wasm: ManifoldToplevel): MeshData | undefined => {
  const element = elements[id];
  if (!element) {
    return undefined;
  }
  if (stringProp(element, 'op') === 'shell') {
    return sheetsMesh(elements, (stringProp(element, 'operands') ?? '').split(/\s+/).filter(Boolean));
  }
  const names = [...(stringProp(element, 'operands') ?? '').split(/\s+/), stringProp(element, 'target') ?? ''];
  const meshes = names.flatMap((name) => {
    if (!name || name === id || !elements[name]) {
      return [];
    }
    const result = evaluateSolid(elements, name, wasm);
    return 'mesh' in result ? [result.mesh] : [];
  });
  return meshes.length > 0 ? concat(meshes) : undefined;
};
