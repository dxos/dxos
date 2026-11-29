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
import { selfPierces } from './pierce.ts';
import { type PlaneBasis, planeBasis, ringArea, toPlane } from './regions.ts';
import { type MeshData } from './renderer.ts';
import { parsePoints } from './score.ts';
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

/** Moves every vertex on the face whose outward normal is `normal` by `distance` along it (spacetime's extrusion). */
const extrude = (solid: Manifold, normal: Scene.Vec3, distance: number): Manifold => {
  const length = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const unit = { x: normal.x / length, y: normal.y / length, z: normal.z / length };
  const along = ([x, y, z]: ManifoldVec3) => x * unit.x + y * unit.y + z * unit.z;
  const box = solid.boundingBox();
  const extreme = Math.max(
    ...[box.min, box.max].flatMap((low) =>
      [box.min, box.max].flatMap((mid) => [box.min, box.max].map((high) => along([low[0], mid[1], high[2]]))),
    ),
  );
  const epsilon = 1e-5 * Math.max(1, Math.abs(extreme));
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
    const found = corners.map(() => false);
    moved = solid.warp((vertex) => {
      const index = corners.findIndex(
        (corner) => Math.hypot(vertex[0] - corner.x, vertex[1] - corner.y, vertex[2] - corner.z) <= reach,
      );
      if (index >= 0) {
        found[index] = true;
        vertex[0] += by.x;
        vertex[1] += by.y;
        vertex[2] += by.z;
      }
    });
    // Read first, so the vertices have been walked whether or not the warp waits to be asked.
    const volume = moved.volume();
    const missing = corners[found.indexOf(false)];
    if (missing) {
      throw new SolidError(
        `Solid "${id}" moves a corner its target has none at: ${missing.x},${missing.y},${missing.z}.`,
      );
    }
    if (moved.isEmpty() || !(volume > 0) || selfPierces(toMeshData(moved))) {
      throw new SolidError(`Solid "${id}" moves its corners through the solid.`);
    }
    const result = moved;
    moved = undefined;
    return result;
  } finally {
    moved?.delete();
    solid.delete();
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
const build = (elements: Elements3D, id: string, wasm: ManifoldToplevel, path: readonly string[]): Manifold => {
  const solid = operate(elements, id, wasm, path);
  return path.length > 0 && elements[id]?.kind === 'solid' ? placed(solid, elements[id]) : solid;
};

/** An element's solid before its own placing: a primitive where it stands, or a solid's operation over its operands. */
const operate = (elements: Elements3D, id: string, wasm: ManifoldToplevel, path: readonly string[]): Manifold => {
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
          solids.push(build(elements, operand, wasm, next));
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
      const solid = build(elements, target, wasm, next);
      return profile && basis ? extrudeRegion(wasm, solid, profile, basis, distance) : extrude(solid, face, distance);
    }
    case 'move': {
      const target = stringProp(element, 'target');
      const corners = parsePoints(element.props?.vertices);
      const by = vecProp(element, 'by');
      if (!target || !corners || corners.length === 0 || !by) {
        throw new SolidError(`Solid "${id}" needs a target, vertices and how far they move.`);
      }
      return moveCorners(build(elements, target, wasm, next), corners, by, id);
    }
    case 'erase': {
      const target = stringProp(element, 'target');
      if (!target || !vecProp(element, 'face')) {
        throw new SolidError(`Solid "${id}" needs a target and a face to erase.`);
      }
      // The face is only not drawn (see `erasuresOf`): what is built over this solid has it whole.
      return build(elements, target, wasm, next);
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
const erasuresOf = (elements: Elements3D, id: string, path: readonly string[]): Erasure[] => {
  const element = elements[id];
  const op = element?.kind === 'solid' ? stringProp(element, 'op') : undefined;
  const target = element && stringProp(element, 'target');
  if (!element || !op || !target || !OVER_ONE.has(op) || path.includes(id)) {
    return [];
  }
  const under = elements[target];
  // A solid another builds from is built where it stands (see `build`), and so are the faces erased from it.
  const carried = erasuresOf(elements, target, [...path, id]).map((erasure) =>
    under?.kind === 'solid' ? placedErasure(erasure, under) : erasure,
  );
  const face = op === 'erase' ? vecProp(element, 'face') : undefined;
  const profile = ringProp(element, 'profile');
  return face ? [...carried, { face, ...(profile ? { profile } : {}) }] : carried;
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
    const solid = build(elements, id, wasm, []);
    try {
      // An operand of size 0, or a difference that removes everything, builds a valid solid with nothing in it.
      if (solid.isEmpty()) {
        return { error: `Solid "${id}" is empty.` };
      }
      const mesh = toMeshData(solid);
      const drawn = drawnTriangles(wasm, mesh, erasuresOf(elements, id, []));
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
    [...(stringProp(element, 'operands') ?? '').split(/\s+/), stringProp(element, 'target') ?? ''].forEach(visit);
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

/** What a solid that cannot be built draws instead: its operands that do exist, each as itself (Review Focus 4). */
export const fallbackMesh = (elements: Elements3D, id: string, wasm: ManifoldToplevel): MeshData | undefined => {
  const element = elements[id];
  if (!element) {
    return undefined;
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
