//
// Copyright 2026 DXOS.org
//

//
// The Babylon side of the 3D renderer: one engine with no render loop, drawn once per call, so the frame on screen is
// the frame for the values given and an exporter can capture it after `render` returns.
//

import {
  type AbstractEngine,
  type AbstractMesh,
  ArcRotateCamera,
  AxisDragGizmo,
  BoundingInfo,
  Camera,
  Color3,
  Color4,
  Constants,
  CreateBox,
  CreateCylinder,
  CreateDashedLines,
  CreateGreasedLine,
  CreateGround,
  CreateIcoSphere,
  CreateLines,
  CreateLineSystem,
  CreatePlane,
  CreateSphere,
  DirectionalLight,
  Engine,
  GizmoManager,
  type GreasedLineBaseMesh,
  GreasedLineMeshMaterialType,
  GreasedLineSimpleMaterial,
  HemisphericLight,
  HighlightLayer,
  type IAxisScaleGizmo,
  type LinesMesh,
  type Material,
  Matrix,
  Mesh,
  type Observer,
  Quaternion,
  Scene,
  type ShaderMaterial,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  UtilityLayerRenderer,
  Vector2,
  Vector3,
  VertexData,
} from '@babylonjs/core';

import { type Instance3D } from '@dxos/animation';
import { type Scene as Model } from '@dxos/scene';

import { NEU_PALETTE, type NeuPalette, type ThemeMode } from '../model/index.ts';
import { DETENT_PX, snapTo } from '../utils/index.ts';
import { orthoHalfHeight, planePoint, project, toOrbit } from './camera.ts';
import { type Box, type FaceRef, snapSides } from './faces.ts';
import { AXIS_COLORS, GRID_MAJOR_EVERY, GRID_MINOR, groundAxes, groundGrid } from './grid.ts';
import { inferAlong, meshPoints } from './infer.ts';
import { meshData } from './io/index.ts';
import {
  LATTICE_OPACITY,
  PRESENTATION_BACKGROUND,
  RIM_STRENGTH,
  createLatticeMaterial,
  createRimMaterial,
  createSurfaceMaterial,
  setLattice,
  setNeuAccent,
  setOpen,
  setRim,
  setSurface,
} from './materials.ts';
import { creasedNormals } from './normals.ts';
import { GROUND_PLANE, type WorkPlane } from './plane.ts';
import { ringCenter, sameRing, triangulate } from './regions.ts';
import { type RenderItem, type RenderList } from './render-list.ts';
import { sketchData } from './sketch.ts';
import { type MaterialSpec, type Theme3D, isNeuTheme, materialSpec, themeMode3D } from './style.ts';

/** The outline of a selected item: the theme's focus blue. */
/** The selection colour when the host gives none. */
const DEFAULT_SELECTION = '#3b82f6';

/** The colour of faces a move is flush with when the host gives none: the amber of `SNAP_HIGHLIGHT_CLASS`. */
const DEFAULT_SNAP = '#f59e0b';

/** The screen size of the marker on a point a drag is held on, in CSS pixels. */
const SNAP_POINT_PX = 6;

/**
 * The screen sizes of what marks an opened item's parts, in CSS pixels: a selected edge and point, and the slighter
 * ones of the edge or point under the pointer, which is not selected yet.
 */
const PART_EDGE_PX = 4;
const PART_POINT_PX = 11;
const HOVER_EDGE_PX = 2;
const HOVER_POINT_PX = 7;

/** How far a line or a pane on a face stands off it, so the face's own triangles do not stripe it. */
const FACE_LIFT = 0.002;

/** How far an axis guide runs each way: past anything in view. */
const GUIDE_REACH = 1000;

/** Whether a Neu item casts a contact shadow: a solid body, not a see-through shell or a composite's frame. */
export const castsNeuShadow = (spec: MaterialSpec, item: Pick<RenderItem, 'frame'>): boolean =>
  spec.kind === 'neu' && spec.alpha >= 0.999 && item.frame !== true;

/** How often, and for how long, a disposed renderer waits for Babylon to finish decoding its PBR lookup texture. */
const DECODE_POLL = 16;
const DECODE_WAIT = 2_000;

/** The half-width of a Neu theme's ground plane: past the camera's reach, so its edge never shows. */
const NEU_GROUND_EXTENT = 1000;

/** How far a Neu contact shadow darkens the ground (0 black, 1 none), per mode: dark grounds have less room to darken. */
const NEU_SHADOW_DARKNESS: Record<ThemeMode, number> = { light: 0.72, dark: 0.55 };

/** Neu's sky and key light per mode: a dark ground is lit harder, so a body's top still rises above it. */
const NEU_LIGHTS: Record<ThemeMode, { sky: number; key: number }> = {
  light: { sky: 0.72, key: 0.3 },
  dark: { sky: 1.15, key: 0.6 },
};

/** The radius of the faint lattice sphere the presentation theme draws behind everything. */
const BACKDROP_RADIUS = 4000;

/**
 * Triangle geometry for an item Babylon has no builder for (a solid, a drawn face), in the item's local units. `drawn`
 * is the triangles drawn where they are not all of these: a solid with a face erased, which is still closed for
 * everything that reads its triangles and is drawn open.
 */
export type MeshData = {
  positions: Float32Array;
  indices: Uint32Array;
  drawn?: { positions: Float32Array; indices: Uint32Array };
};

/**
 * What is drawn of an item opened to its parts, in the world: its selected faces (each the side of its bounds its
 * normal points out of, or the face whose outline is `ring`) and its selected edges and points, and the edge or point
 * the pointer is over (`hover`), drawn slighter, so what a click would pick shows before it. Nothing else of it is
 * marked, so what is selected is all that stands out.
 */
export type PartMarks = {
  faces?: readonly { normal: Model.Vec3; ring?: readonly Model.Vec3[] }[];
  edges?: readonly (readonly [Model.Vec3, Model.Vec3])[];
  points?: readonly Model.Vec3[];
  hover?: { edge?: readonly [Model.Vec3, Model.Vec3]; point?: Model.Vec3 };
};

/**
 * Supplies the geometry of items drawn from data rather than a builder, in units the item's scale multiplies: a solid's
 * in its scene's coordinates (its scale is the frame's), a rounded cube at unit size.
 */
export type GeometrySource = ((item: RenderItem) => MeshData | undefined) & {
  /**
   * Why the solid `id` cannot be built from `elements`, its layout's resolved elements, where the source builds solids;
   * undefined when it can. An editor asks before it writes an operation, which would otherwise draw as its operands.
   */
  problem?: (elements: RenderItem['elements'], id: string) => string | undefined;
};

type ItemMeshes = {
  /** What the meshes were built for; a change of kind or look rebuilds them, and one of geometry alone refills them. */
  signature: string;
  /** The triangles the surface was given, for an item drawn from data. */
  data?: MeshData;
  surface: Mesh;
  material: Material;
  rim?: { mesh: Mesh; material: ShaderMaterial };
  lattice?: { mesh: Mesh; material: StandardMaterial };
  /**
   * What draws a sketch's item, which is no body: an edge's line, a child of a surface that only carries its place and
   * extent, or a face's back, a child of its front, each side in a tone of its own.
   */
  /** `alpha` is how clear an edge's item is, since a line's material draws opaque whatever its alpha. */
  sketch?: { line: GreasedLineBaseMesh; alpha: number } | { back: Mesh; backMaterial: StandardMaterial };
};

/**
 * How a sketch is drawn, so that it reads as lines and sheets and not as bodies: an edge as a line of one width on
 * screen however far it is, and a face unlit and a little see-through, its front lighter than its back, which is
 * bluish. The line is the tone that stands out from the ground, since a dark line on a dark ground would not show,
 * and the faces are kept apart from it, so an edge shows where it runs along one.
 */
const SKETCH_TONES = {
  light: { line: '#1f2937', front: '#f1f5f9', back: '#b6c4da' },
  dark: { line: '#f8fafc', front: '#94a3b8', back: '#5b7399' },
} as const;
const SKETCH_ALPHA = 0.85;
/** An edge's width in CSS pixels, and a selected one's. */
const EDGE_PX = 1.5;
const EDGE_SELECTED_PX = 3;
/** How much of the selection colour a selected face takes. */
const FACE_TINT = 0.55;

/** Whether a `#rrggbb` colour is nearer black than white. */
const isDark = (hex: string): boolean => {
  const { r, g, b } = Color3.FromHexString(hex.slice(0, 7));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
};

export type SceneRenderer3DOptions = {
  theme: Theme3D;
  /** The app's light or dark mode, for a look that follows it; light when unset. */
  mode?: ThemeMode;
  /** The CAD background, read from the surface the view sits on. */
  background: string;
  /** The selection colour (the theme's focus colour, as the 2D canvas's selection frame); a blue when unset. */
  selection?: string;
  /** The colour of faces a move or extrusion is flush with, apart from the selection's (see `SNAP_HIGHLIGHT_CLASS`). */
  snap?: string;
} & (
  | { canvas: HTMLCanvasElement; engine?: undefined }
  /** An engine of the caller's, e.g. a `NullEngine` in a test. */
  | { engine: AbstractEngine; canvas?: undefined }
);

/** What a pick under the pointer found: an item's render-list key, and where the ray met it or the ground. */
export type PickResult = { item?: string; point?: Model.Vec3; normal?: Model.Vec3 };

/** The render-list key a surface carries, and whether it is a composite's frame. */
const pickTag = (mesh: AbstractMesh): { key: string; frame: boolean } | undefined => {
  const metadata: unknown = mesh.metadata;
  if (typeof metadata !== 'object' || metadata === null || !('key' in metadata) || typeof metadata.key !== 'string') {
    return undefined;
  }
  return { key: metadata.key, frame: 'frame' in metadata && metadata.frame === true };
};

const vec3 = ({ x, y, z }: Vector3): Model.Vec3 => ({ x, y, z });

/** Whether `key` is one of `keys`, a part nested in one, or a frame round one: what moves with them or wraps them. */
const related = (key: string, keys: readonly string[]): boolean =>
  keys.some((other) => other === key || key.startsWith(`${other}/`) || other.startsWith(`${key}/`));

const sameVec = (left: Model.Vec3, right: Model.Vec3): boolean =>
  left.x === right.x && left.y === right.y && left.z === right.z;

export type GizmoMode = 'move' | 'rotate' | 'scale';

/** An item's transform in world space (rotation in Euler degrees), as a gizmo drag leaves it. */
export type WorldTransform = { center: Model.Vec3; rotation: Model.Vec3; scale: Model.Vec3 };

/** A selection box: a unit cube's edges, placed and sized to the bounds `min` to `max`. */
type SelectionBox = { mesh: LinesMesh; min: Vector3; max: Vector3 };

/**
 * Puts a selection box on the world-aligned bounds of the meshes as they now are, all of them together; a box
 * already there is left alone.
 */
const fitBox = (box: SelectionBox, surfaces: readonly AbstractMesh[]): void => {
  const [first, ...rest] = surfaces.map((surface) => {
    surface.computeWorldMatrix(true);
    return surface.getBoundingInfo().boundingBox;
  });
  if (!first) {
    return;
  }
  const min = rest.reduce((low, bounds) => Vector3.Minimize(low, bounds.minimumWorld), first.minimumWorld);
  const max = rest.reduce((high, bounds) => Vector3.Maximize(high, bounds.maximumWorld), first.maximumWorld);
  if (min.equalsWithEpsilon(box.min) && max.equalsWithEpsilon(box.max)) {
    return;
  }
  box.min.copyFrom(min);
  box.max.copyFrom(max);
  box.mesh.position.copyFrom(min);
  box.mesh.scaling.copyFrom(max.subtract(min));
};

const degrees = (radians: number) => Math.round(((radians * 180) / Math.PI) * 1000) / 1000 + 0;

const worldTransform = (mesh: AbstractMesh): WorldTransform => {
  const rotation = mesh.rotationQuaternion?.toEulerAngles() ?? mesh.rotation;
  return {
    center: vec3(mesh.position),
    rotation: { x: degrees(rotation.x), y: degrees(rotation.y), z: degrees(rotation.z) },
    scale: vec3(mesh.scaling),
  };
};

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** A mesh's orientation as a quaternion, whichever of the two Babylon holds it in. */
const turnOf = (mesh: AbstractMesh): Quaternion =>
  mesh.rotationQuaternion?.clone() ?? Quaternion.FromEulerVector(mesh.rotation);

const geometryIds = new WeakMap<MeshData, number>();
let nextGeometryId = 1;

/** What an item's meshes are built from; a change rebuilds or refills them. Geometry counts by identity, not size. */
export const itemSignature = (kind: string, spec: MaterialSpec, data: MeshData | undefined): string => {
  let geometry = 0;
  if (data) {
    geometry = geometryIds.get(data) ?? nextGeometryId++;
    geometryIds.set(data, geometry);
  }
  return `${kind}:${spec.kind}:${spec.edges}:${geometry}`;
};

/** A signature without its geometry: the kind and look, which the meshes and their materials are made for. */
const builtFor = (signature: string): string => signature.slice(0, signature.lastIndexOf(':'));

/** Gives a mesh the triangles `data` draws, creased, in place of any it has. */
const setTriangles = (mesh: Mesh, data: MeshData): void => {
  const { positions, indices, normals } = creasedNormals(data.drawn ?? data);
  const vertices = new VertexData();
  vertices.positions = positions;
  vertices.indices = indices;
  vertices.normals = normals;
  vertices.applyToMesh(mesh);
  // An erased face's corners may be in no drawn triangle, but the solid is still closed to everything that edits it.
  if (data.drawn) {
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (let index = 0; index + 2 < data.positions.length; index += 3) {
      const point = new Vector3(data.positions[index], data.positions[index + 1], data.positions[index + 2]);
      min.minimizeInPlace(point);
      max.maximizeInPlace(point);
    }
    mesh.setBoundingInfo(new BoundingInfo(min, max));
  }
};

/** The most frames drawn while waiting for shaders, so a shader that never compiles cannot keep the view drawing. */
const SETTLE_FRAMES = 120;

/** Frames drawn after a selection changes, so the outline's effect compiles and shows. */
const OUTLINE_FRAMES = 3;

/** The least a scale gizmo sizes an axis to, so a handle pulled through the item never turns it inside out. */
const MIN_GIZMO_SCALE = 0.01;

/** A handle of the scale gizmo: one axis, or the even one in the middle. */
type ScaleHandle = 'x' | 'y' | 'z' | 'even';

/** The rendering group selection boxes draw in, after the scene with its depth cleared. */
const OVERLAY_GROUP = 1;

/** The colour and strength of the lines hidden geometry is drawn in: apart from the selection's and the axes'. */
const HIDDEN_COLOR = '#22d3ee';
const HIDDEN_ALPHA = 0.7;

/** What the gizmos snap to with snapping on: the ground grid's minor spacing, 15 degrees and a tenth of the size. */
export const SNAP = { move: GRID_MINOR, rotate: 15, scale: 0.1 } as const;

/** The ground grid's half-width, in scene units. */
const GRID_EXTENT = 20;

/**
 * The node the move gizmo stands on for an item: `offset` is how far the middle of the item's box is from its mesh's
 * position, and `follow` keeps the node there between drags.
 */
type GizmoAnchor = { node: TransformNode; mesh: AbstractMesh; offset: Vector3; follow: Observer<Scene> };

/** Draws a render list; never reads a clock and never writes ECHO. */
export class SceneRenderer3D {
  readonly #engine: AbstractEngine;
  #view?: Model.Camera3D;
  #gizmos?: GizmoManager;
  #gizmoEnd?: (after: WorldTransform, group: Record<string, WorldTransform>) => void;
  // The other selected items, which a gizmo drag carries along with the one it is on.
  #group: string[] = [];
  // Babylon's default utility layer is one per process, on whichever scene was made last; a renderer keeps its own.
  #layers?: { normal: UtilityLayerRenderer; depth: UtilityLayerRenderer };
  #dragged = false;
  // A gizmo drag under way: where the item started, where the pointer alone would have put it, and its box's low corner.
  #drag?: {
    position: Vector3;
    rotation: Vector3;
    turn: Quaternion;
    scaling: Vector3;
    free: Vector3;
    last: Vector3;
    corner: Vector3;
    /** The far corner of the lead's box from its position, so both its sides along an axis can meet another's. */
    extent: Vector3;
    /** The boxes of the items not moving, which the lead's sides are held flush against. */
    others: Record<string, Box>;
    group: { mesh: AbstractMesh; position: Vector3; turn: Quaternion; scaling: Vector3 }[];
    /** The scale handle being pulled and how far it has gone along its axis, in world units. */
    pull?: { handle: ScaleHandle; distance: number };
    /** The points of the items not moving that a drag along one axis is inferred from. */
    points: Model.Vec3[];
    /** Where the gizmo grabs the lead, from its position: the anchor's offset, or nothing when it is on the mesh. */
    grab: Vector3;
  };
  readonly #observed = new WeakSet<object>();
  /**
   * The move gizmo standing free of any item, which moves an opened item's selected parts: the node it is on, where
   * that stood when a drag began and where the pointer alone would have put it since, and who hears of the drag.
   */
  #handle?: {
    node: TransformNode;
    start: Vector3;
    free: Vector3;
    last: Vector3;
    dragging: boolean;
    on: { move: (delta: Model.Vec3) => void; end: (delta: Model.Vec3) => void };
  };
  /**
   * The node the move gizmo stands on in place of an item's mesh, kept at the middle of the item's box: a solid built
   * from others is drawn about the world's origin, where a gizmo on its mesh would stand, apart from the body.
   */
  #anchor?: GizmoAnchor;
  // Whether a gizmo is on an item; it, or the face arrow, keeps the view drawing every frame so a drag shows.
  #gizmoOn = false;
  // The single-axis arrow on the face an extrusion pulls: a handle the host drags, so Babylon's drag on it is off.
  #arrow?: { gizmo: AxisDragGizmo; node: TransformNode; direction: string };
  #plane: WorkPlane = GROUND_PLANE;
  #looping = false;
  #settling = false;
  #snap = false;
  #selected = new Set<string>();
  readonly #scene: Scene;
  readonly #camera: ArcRotateCamera;
  readonly #theme: Theme3D;
  readonly #items = new Map<string, ItemMeshes>();
  readonly #links = new Map<string, LinesMesh>();
  readonly #instances: Record<Instance3D['primitive'], Mesh>;
  #grid?: LinesMesh;
  #axes?: LinesMesh;
  /** Whether hidden geometry is drawn, and the lines drawn for each item with what they were made from. */
  #hidden = false;
  readonly #wires = new Map<string, { mesh: LinesMesh; signature: string }>();
  readonly #highlight: HighlightLayer;
  /** The meshes kept out of the outline's mask and stencil: every mesh but the selected items'. */
  readonly #excluded = new Set<Mesh>();
  readonly #watched = new WeakSet<Mesh>();
  #selection: string;
  readonly #boxes = new Map<string, SelectionBox>();
  /**
   * The item opened to its parts and what is marked of it: each selected face a pane over that side of the item's
   * bounds, or over its own outline; each selected edge a bar, each selected point and offered corner a dot.
   */
  #partSelection?: { key: string; marks: Required<PartMarks>; signature: string };
  #faceMeshes: { mesh: Mesh; normal: Model.Vec3; center: Vector3 }[] = [];
  /** The bars and dots, each kept a fixed size on screen: its mesh, where it is and how many pixels across. */
  #partMeshes: { mesh: Mesh; at: Model.Vec3; pixels: number; length?: number }[] = [];
  #partMaterial?: StandardMaterial;
  /** Whether the bars and dots were made for an item that is drawn: one that comes or goes makes them anew. */
  #partsDrawn = false;
  /** The face under the pointer, tinted faintly and outlined: that side of its item's bounds, or its `ring`. */
  #faceHover?: { key: string; normal: Model.Vec3; ring?: readonly Model.Vec3[] };
  #faceHoverMesh?: { fill: Mesh; line: LinesMesh; outline: Vector3[] };
  /** The lines scored across items' faces, each a child of its item's surface so it moves, turns and resizes with it. */
  readonly #scores = new Map<string, { line: LinesMesh; surface: Mesh; signature: string }>();
  /** A line being drawn, in the snap colour. */
  #guideLine?: { points: Model.Vec3[]; mesh: LinesMesh; color: string };
  #snapColor: string;
  /** The faces of other items a move or extrusion is flush with, drawn in the snap colour. */
  #snapFaces: { face: FaceRef; fill: Mesh; line: LinesMesh }[] = [];
  /** The point a drag is held on, marked in the snap colour. */
  #snapPoint?: { point: Model.Vec3; mesh: Mesh };
  /** The world axis a drag is held to, drawn through where it was grabbed in that axis's colour. */
  #axisGuide?: { origin: Model.Vec3; axis: 'x' | 'y' | 'z'; mesh: LinesMesh };
  /** The point a drag held to one direction is inferred from, and the dashed guide from it to what it lands. */
  #inference?: { point: Model.Vec3; to: Model.Vec3; mesh: LinesMesh };
  /** Each item's inference points, with the triangles and placement they were read from. */
  readonly #inferencePoints = new Map<string, { positions: unknown; placed: string; points: Model.Vec3[] }>();
  /** A Neu theme's tones: the 2D Neu themes', so the two dimensions share a ground in each mode. */
  readonly #palette?: NeuPalette;
  /** A Neu theme's ground plane and the shadows the items cast on it. */
  readonly #ground?: { mesh: Mesh; shadows: ShadowGenerator };
  readonly #background: string;

  constructor({
    canvas,
    engine,
    theme,
    mode = 'light',
    background,
    selection = DEFAULT_SELECTION,
    snap = DEFAULT_SNAP,
  }: SceneRenderer3DOptions) {
    this.#theme = theme;
    this.#selection = selection;
    this.#snapColor = snap;
    const presentation = theme === 'presentation';
    const neuMode = themeMode3D(theme, mode);
    this.#palette = isNeuTheme(theme) ? NEU_PALETTE[neuMode] : undefined;
    this.#background = this.#palette?.ground ?? (presentation ? PRESENTATION_BACKGROUND : background);
    this.#engine =
      engine ?? new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, adaptToDeviceRatio: true });
    this.#scene = new Scene(this.#engine);
    this.#scene.clearColor = Color4.FromHexString(`${this.#background}ff`);
    // Dithering keeps the smooth shading of large spheres from banding in 8-bit colour.
    this.#scene.imageProcessingConfiguration.ditheringEnabled = true;

    this.#camera = new ArcRotateCamera('camera', 0, Math.PI / 3, 10, Vector3.Zero(), this.#scene);
    this.#camera.minZ = 0.05;
    this.#camera.maxZ = BACKDROP_RADIUS * 4;
    this.#camera.lowerRadiusLimit = null;
    this.#camera.upperRadiusLimit = null;

    if (presentation) {
      const ambient = new HemisphericLight('ambient', new Vector3(0, 1, 0), this.#scene);
      ambient.intensity = 0.6;
      ambient.groundColor = new Color3(0.6, 0.6, 0.6);
      const key = new DirectionalLight('key', new Vector3(-20, -40, -30), this.#scene);
      key.intensity = 2.4;
      this.#createBackdrop();
    } else if (this.#palette) {
      this.#ground = this.#createNeuGround(this.#palette, neuMode);
    } else {
      const light = new HemisphericLight('light', new Vector3(0.3, 1, -0.4), this.#scene);
      light.intensity = 1;
      light.groundColor = new Color3(0.35, 0.35, 0.4);
    }

    this.#instances = { sphere: this.#createInstanceMesh('sphere'), cube: this.#createInstanceMesh('cube') };
    // A screen-space stroke round the silhouette: an outline pushed out along vertex normals splits at a box's corners,
    // whose faces have normals of their own.
    this.#highlight = new HighlightLayer('selection', this.#scene, {
      isStroke: true,
      blurHorizontalSize: 0.5,
      blurVerticalSize: 0.5,
    });
    this.#highlight.innerGlow = false;
    // Another mesh in the outline's mask cuts the selected silhouette where it intersects or shares a face (which
    // z-fights there), striping the stroke; with every other mesh excluded the mask is the whole silhouette.
    // Swept before each frame, since meshes come and go with the items, links, boxes and grid.
    // (An instanced mesh draws with its source, so excluding the source covers it.)
    this.#scene.onBeforeRenderObservable.add(() =>
      this.#scene.meshes.forEach((mesh) => mesh instanceof Mesh && this.#exclude(mesh)),
    );
    // The stroke is drawn where the stencil is not the selection's, so a selected item marks its whole silhouette, even
    // where another item is in front of it; excluded meshes write no stencil at all.
    this.#scene.onBeforeCameraRenderObservable.add(() => this.#engine.setStencilOperationDepthFail(Constants.REPLACE));
    this.#scene.onAfterCameraRenderObservable.add(() => this.#engine.setStencilOperationDepthFail(Constants.KEEP));
    // Selection boxes draw over the scene, as 2D's frame does, so a face that an edge lies on cannot z-fight with it.
    this.#scene.setRenderingAutoClearDepthStencil(OVERLAY_GROUP, true, true, false);
    // A gizmo moves, turns and scales a mesh on every frame of a drag, and the document has none of it until the release.
    this.#scene.onBeforeRenderObservable.add(() => this.#fitBoxes());
  }

  /** The colour the view clears to, as `#rrggbb`. */
  get background(): string {
    return this.#background;
  }

  /** The height of the Neu ground: the grid's plane, or under the lowest item; none in other looks. */
  get groundLevel(): number | undefined {
    return this.#ground?.mesh.position.y;
  }

  /** The selection colour, as a hex string. */
  get highlightColor(): string {
    return this.#selection;
  }

  /** Each selected item's world-aligned bounding box: its corners, colour and whether it draws over the scene, by key. */
  get boxes(): Record<string, { min: Vector3; max: Vector3; color: string; onTop: boolean }> {
    return Object.fromEntries(
      [...this.#boxes].map(([key, { mesh, min, max }]) => [
        key,
        { min, max, color: mesh.color.toHexString().toLowerCase(), onTop: mesh.renderingGroupId === OVERLAY_GROUP },
      ]),
    );
  }

  /** The world size of the item `key` along the axis `direction` is nearest, from its world-aligned bounds. */
  extent(key: string, direction: Model.Vec3): number | undefined {
    const mesh = this.#items.get(key)?.surface;
    if (!mesh) {
      return undefined;
    }
    mesh.computeWorldMatrix(true);
    const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
    const size = maximumWorld.subtract(minimumWorld);
    const [x, y, z] = [Math.abs(direction.x), Math.abs(direction.y), Math.abs(direction.z)];
    return x >= y && x >= z ? size.x : y >= z ? size.y : size.z;
  }

  /** The meshes that would cut into the selection outline's mask: none, whatever overlaps the selection. */
  get outlineOccluders(): string[] {
    return this.#scene.meshes
      .filter((mesh) => mesh instanceof Mesh && !this.#excluded.has(mesh) && !this.#highlight.hasMesh(mesh))
      .map((mesh) => mesh.name);
  }

  /** Turns gizmo snapping on (to the minor grid, 15 degrees and a tenth) or off. */
  setSnap(snap: boolean): void {
    this.#snap = snap;
    this.#applySnap();
  }

  /** The steps the gizmos snap to: a move in scene units, a turn in degrees, a scale factor; zero when free. */
  get gizmoSnap(): { move: number; rotate: number; scale: number } {
    return this.#snap ? { move: SNAP.move, rotate: SNAP.rotate, scale: SNAP.scale } : { move: 0, rotate: 0, scale: 0 };
  }

  /** The first selected face as drawn: the item, its normal, the pane's centre and colour. */
  get face(): { key: string; normal: Model.Vec3; center: Vector3; color: string } | undefined {
    const [first] = this.#faceMeshes;
    return this.#partSelection && first
      ? { key: this.#partSelection.key, normal: first.normal, center: first.center, color: this.#selection }
      : undefined;
  }

  /**
   * The opened item's parts as drawn: how many faces are tinted, the selected edges and points (in the world), their
   * colour, and each bar's or dot's width on screen in CSS pixels.
   */
  get parts():
    | {
        key: string;
        faces: number;
        edges: (readonly [Model.Vec3, Model.Vec3])[];
        points: Model.Vec3[];
        hover: NonNullable<PartMarks['hover']>;
        widths: number[];
        color: string;
      }
    | undefined {
    const selection = this.#partSelection;
    return (
      selection && {
        key: selection.key,
        faces: this.#faceMeshes.length,
        edges: [...selection.marks.edges],
        points: [...selection.marks.points],
        hover: selection.marks.hover,
        widths: this.#partMeshes.map(({ mesh, at }) => mesh.scaling.x * this.#pixelsAt(at)),
        color: this.#selection,
      }
    );
  }

  /**
   * Marks the parts of item `key`, which is opened to them: its selected faces tinted, its selected edges and points
   * drawn over it; nothing when `key` is undefined.
   */
  selectParts(key: string | undefined, marks: PartMarks = {}): void {
    const { faces = [], edges = [], points = [], hover = {} } = marks;
    const signature = JSON.stringify([key, faces, edges, points, hover]);
    if (signature === (this.#partSelection?.signature ?? JSON.stringify([undefined, [], [], [], {}]))) {
      return;
    }
    this.#partSelection = key === undefined ? undefined : { key, marks: { faces, edges, points, hover }, signature };
    this.#drawFace();
    this.#drawParts();
    this.#redrawWhenReady();
  }

  /** The hovered face as drawn: the item, its normal and the closed loop round it. */
  get hoveredFace(): { key: string; normal: Model.Vec3; outline: Vector3[] } | undefined {
    return this.#faceHover && this.#faceHoverMesh
      ? { ...this.#faceHover, outline: this.#faceHoverMesh.outline }
      : undefined;
  }

  /**
   * Outlines the face of item `key` that `normal` points out of: the side of its bounds along that axis, or the face
   * whose outline is `ring` (in the world); none when `key` is undefined.
   */
  hoverFace(key: string | undefined, normal?: Model.Vec3, ring?: readonly Model.Vec3[]): void {
    const next = key === undefined || !normal ? undefined : { key, normal, ...(ring ? { ring } : {}) };
    const current = this.#faceHover;
    if (
      current?.key === next?.key &&
      current?.normal.x === next?.normal.x &&
      current?.normal.y === next?.normal.y &&
      current?.normal.z === next?.normal.z &&
      sameRing(current?.ring, next?.ring)
    ) {
      return;
    }
    this.#faceHover = next;
    this.#drawFace();
    if (this.#view) {
      this.#scene.render();
      // A new outline's shader compiles after this frame, which then draws nothing of it.
      this.#scene.executeWhenReady(() => this.#scene.render());
    }
  }

  /** Changes the selection colour, e.g. when the theme does. */
  setSelectionColor(color: string): void {
    if (color === this.#selection) {
      return;
    }
    this.#selection = color;
    this.#partMaterial && (this.#partMaterial.emissiveColor = Color3.FromHexString(color));
    this.#highlight.removeAllMeshes();
    this.#clearBoxes();
    this.#outline();
    this.#view && this.#scene.render();
  }

  /** The keys of the items outlined as selected. */
  get highlighted(): string[] {
    return [...this.#items].flatMap(([key, { surface }]) => (this.#highlight.hasMesh(surface) ? [key] : []));
  }

  /** Whether the ground grid is drawn. */
  get grid(): boolean {
    return this.#grid?.isEnabled() ?? false;
  }

  /** Shows or hides the grid, on the work plane, made the first time it shows. */
  setGrid(visible: boolean): void {
    if (visible === this.grid) {
      return;
    }
    if (visible && !this.#grid) {
      this.#grid = this.#createGrid();
      this.#placeGrid();
    }
    this.#grid?.setEnabled(visible);
    this.#redraw();
  }

  /** Whether the axes are drawn. */
  get axes(): boolean {
    return this.#axes?.isEnabled() ?? false;
  }

  /** Shows or hides the x, y and z axes in red, green and blue, made the first time they show. */
  setAxes(visible: boolean): void {
    if (visible === this.axes) {
      return;
    }
    if (visible && !this.#axes) {
      this.#axes = this.#createAxes();
    }
    this.#axes?.setEnabled(visible);
    this.#redraw();
  }

  /**
   * How a sketch's edge or face is drawn: an edge's colour and its width on screen in CSS pixels, or a face's front
   * and back tones; undefined for an item that is neither, or is not drawn.
   */
  sketched(
    key: string,
  ): { edge: { color: string; width: number } } | { face: { front: string; back: string } } | undefined {
    const meshes = this.#items.get(key);
    if (!meshes?.sketch) {
      return undefined;
    }
    if ('line' in meshes.sketch) {
      const line: Material | null = meshes.sketch.line.material;
      return line instanceof GreasedLineSimpleMaterial
        ? {
            edge: {
              color: line.color?.toHexString().toLowerCase() ?? '',
              width: (line.width * this.#engine.getHardwareScalingLevel()) / 2,
            },
          }
        : undefined;
    }
    const front = meshes.material instanceof StandardMaterial ? meshes.material.emissiveColor : Color3.Black();
    return {
      face: {
        front: front.toHexString().toLowerCase(),
        back: meshes.sketch.backMaterial.emissiveColor.toHexString().toLowerCase(),
      },
    };
  }

  /** Whether hidden geometry is drawn. */
  get hiddenGeometry(): boolean {
    return this.#hidden;
  }

  /** How many triangle edges are drawn over item `key` as its hidden geometry; undefined when none are. */
  hiddenEdges(key: string): number | undefined {
    const wire = this.#wires.get(key);
    return wire && wire.mesh.getTotalVertices() / 2;
  }

  /**
   * Shows or hides the hidden geometry, a debugging aid: every edge of every triangle each item is made of, drawn over
   * the bodies, so the far side, the diagonals inside a flat face, the slivers a join left and an erased face all show.
   */
  setHiddenGeometry(visible: boolean): void {
    if (visible === this.#hidden) {
      return;
    }
    this.#hidden = visible;
    this.#drawWires();
    this.#redraw();
  }

  /** Matches the drawing buffer to the canvas's size. */
  resize(): void {
    this.#engine.resize();
    // An edge's width on screen is worked out from the drawing buffer's size.
    const size = new Vector2(this.#engine.getRenderWidth(), this.#engine.getRenderHeight());
    for (const { sketch } of this.#items.values()) {
      const line: Material | null = sketch && 'line' in sketch ? sketch.line.material : null;
      if (line instanceof GreasedLineSimpleMaterial) {
        line.resolution = size;
      }
    }
    // Resizing clears the drawing buffer, so a still view draws its last frame again rather than stay blank.
    this.#view && this.#scene.render();
  }

  /** Draws the items and links, poses the camera, adds the `3d` effect items, then renders one frame. */
  render(
    list: RenderList,
    camera: Model.Camera3D,
    { geometry, effects = [] }: { geometry?: GeometrySource; effects?: readonly Instance3D[] } = {},
  ): void {
    this.#updateItems(list.items, geometry);
    this.#drawWires();
    this.#updateScores(list);
    this.#placeGround();
    this.#outline();
    this.#drawFace();
    if ((this.#partSelection !== undefined && this.#items.has(this.#partSelection.key)) !== this.#partsDrawn) {
      this.#drawParts();
    }
    this.#updateLinks(list);
    this.#updateInstances(effects);
    this.#pose(camera);
    this.#view = camera;
    this.#sizeParts();
    this.#scene.render();
    // Materials compile asynchronously: draw again once the scene's are ready, and until the outline's are.
    this.#scene.executeWhenReady(() => this.#scene.render());
    this.#settle();
  }

  /**
   * The item under a pixel (CSS pixels from the canvas's top left) and where the ray met it, else where it meets the
   * work plane. `through` looks past composites' frames to the parts inside them, as an editor drilled into one does.
   */
  pick(
    screen: { x: number; y: number },
    { through = false, skip = [] }: { through?: boolean; skip?: readonly string[] } = {},
  ): PickResult {
    const hit = this.#scene.pick(screen.x, screen.y, (mesh) => {
      const tag = pickTag(mesh);
      return tag !== undefined && mesh.isEnabled() && !(through && tag.frame) && !related(tag.key, skip);
    });
    const tag = hit?.hit && hit.pickedMesh ? pickTag(hit.pickedMesh) : undefined;
    if (tag && hit?.pickedPoint) {
      // The triangle's own normal: the vertices' are blended across faces that meet at less than the shading's crease,
      // which is no face's, so a face leaning a little out of line with its neighbour would be found by neither.
      const normal = hit.getNormal(true, false);
      return { item: tag.key, point: vec3(hit.pickedPoint), ...(normal ? { normal: vec3(normal) } : {}) };
    }
    const scaling = this.#engine.getHardwareScalingLevel();
    const viewport = {
      width: this.#engine.getRenderWidth() * scaling,
      height: this.#engine.getRenderHeight() * scaling,
    };
    const point = this.#view && planePoint(this.#view, viewport, screen, this.#plane);
    return point ? { point } : {};
  }

  /** Outlines the items whose keys are given. */
  select(keys: Iterable<string>): void {
    this.#selected = new Set(keys);
    this.#outline();
    if (this.#view) {
      this.#scene.render();
      this.#settle(OUTLINE_FRAMES);
    }
  }

  /**
   * Puts Babylon's gizmo of `mode` on the item `key` (none when either is undefined), drawing every frame while it is
   * on so a drag shows; a drag carries the `group` items along, each by the same move, turn or scale about its own
   * centre, and `onEnd` gets the world transforms of the item and of the group when it ends. A `uniform` scale gizmo
   * keeps only its even handle, for an item whose aspect is locked.
   */
  attachGizmo(
    key: string | undefined,
    mode: GizmoMode | undefined,
    onEnd: (after: WorldTransform, group: Record<string, WorldTransform>) => void,
    { uniform = false, group = [] }: { uniform?: boolean; group?: string[] } = {},
  ): void {
    const drawn = key === undefined ? undefined : this.#items.get(key);
    const mesh = drawn?.surface;
    // A body drawn from triangles in the world stands at the origin; any other item stands at its own place.
    const anchored = mode === 'move' && drawn?.data !== undefined && drawn.sketch === undefined;
    this.attachHandle(undefined);
    if (!anchored || this.#anchor?.mesh !== mesh) {
      this.#unanchor();
    }
    if (!mesh || !mode) {
      this.#gizmos?.attachToMesh(null);
      this.#gizmoEnd = undefined;
      this.#gizmoOn = false;
      this.#updateLoop();
      return;
    }
    const layers = this.#utilityLayers();
    const gizmos = this.#gizmos ?? new GizmoManager(this.#scene, undefined, layers.normal, layers.depth);
    this.#gizmos = gizmos;
    gizmos.usePointerToAttachGizmos = false;
    gizmos.positionGizmoEnabled = mode === 'move';
    gizmos.rotationGizmoEnabled = mode === 'rotate';
    gizmos.scaleGizmoEnabled = mode === 'scale';
    if (anchored) {
      // A move is the same wherever its gizmo stands, so it stands at the body's middle; a turn or a scale stands
      // where it turns or scales the body about.
      const anchor = (this.#anchor ??= this.#anchorOn(mesh));
      gizmos.gizmos.positionGizmo?.attachedNode === anchor.node || gizmos.attachToNode(anchor.node);
    } else {
      gizmos.attachToMesh(mesh);
    }
    const scale = gizmos.gizmos.scaleGizmo;
    if (scale) {
      for (const axis of [scale.xGizmo, scale.yGizmo, scale.zGizmo]) {
        axis.isEnabled = !uniform;
      }
    }
    this.#applySnap();
    this.#gizmoEnd = onEnd;
    this.#group = group.filter((other) => other !== key);
    const handles: [ScaleHandle, IAxisScaleGizmo][] =
      scale && !this.#observed.has(scale)
        ? [
            ['x', scale.xGizmo],
            ['y', scale.yGizmo],
            ['z', scale.zGizmo],
            ['even', scale.uniformScaleGizmo],
          ]
        : [];
    for (const [handle, { dragBehavior }] of handles) {
      // First in line, so a move's travel is counted before the gizmo tells of the move.
      dragBehavior.onDragObservable.add(
        ({ dragDistance }) => {
          const drag = this.#drag;
          if (drag) {
            drag.pull = { handle, distance: (drag.pull?.handle === handle ? drag.pull.distance : 0) + dragDistance };
          }
        },
        undefined,
        true,
      );
    }
    this.#observeGizmos(gizmos);
    this.#gizmoOn = true;
    this.#updateLoop();
  }

  /**
   * Stands a move gizmo at the world point `at`, free of any item (none when `at` is undefined): the handle an opened
   * item's selected parts are moved by. `on.move` hears how far it has been dragged from where it stood, held near the
   * grid as an item's move is, each time it moves; `on.end` hears where the drag landed. Its up arrow points along
   * `up` (the world's up when undefined) with the other two square to it, so a face is moved along its own normal. It
   * takes the place of an item's gizmo, and a drag under way keeps its place and its turn whatever is asked.
   */
  attachHandle(
    at: Model.Vec3 | undefined,
    on?: { move: (delta: Model.Vec3) => void; end: (delta: Model.Vec3) => void },
    up?: Model.Vec3,
  ): void {
    if (!at || !on) {
      const handle = this.#handle;
      if (handle) {
        this.#gizmos?.gizmos.positionGizmo?.attachedNode === handle.node && this.#gizmos.attachToNode(null);
        handle.node.dispose();
        this.#handle = undefined;
        this.#gizmoOn = false;
        this.#updateLoop();
      }
      return;
    }
    this.#unanchor();
    const layers = this.#utilityLayers();
    const gizmos = this.#gizmos ?? new GizmoManager(this.#scene, undefined, layers.normal, layers.depth);
    this.#gizmos = gizmos;
    gizmos.usePointerToAttachGizmos = false;
    gizmos.positionGizmoEnabled = true;
    gizmos.rotationGizmoEnabled = false;
    gizmos.scaleGizmoEnabled = false;
    const place = new Vector3(at.x, at.y, at.z);
    const handle = this.#handle ?? {
      node: new TransformNode('part-handle', this.#scene),
      start: place.clone(),
      free: place.clone(),
      last: place.clone(),
      dragging: false,
      on,
    };
    handle.on = on;
    if (!handle.dragging) {
      handle.node.position.copyFrom(place);
      const toward = up ? new Vector3(up.x, up.y, up.z) : Vector3.Up();
      handle.node.rotationQuaternion =
        toward.length() > 0
          ? Quaternion.FromUnitVectorsToRef(Vector3.Up(), toward.normalize(), new Quaternion())
          : Quaternion.Identity();
      handle.node.computeWorldMatrix(true);
    }
    this.#handle = handle;
    gizmos.gizmos.positionGizmo?.attachedNode === handle.node || gizmos.attachToNode(handle.node);
    this.#applySnap();
    this.#gizmoEnd = undefined;
    this.#group = [];
    this.#observeGizmos(gizmos);
    this.#gizmoOn = true;
    this.#updateLoop();
  }

  /**
   * A node at the middle of `mesh`'s box for the move gizmo to stand on, kept there each frame while no drag is under
   * way, since the body's triangles can change after the gizmo is put on it.
   */
  #anchorOn(mesh: AbstractMesh): GizmoAnchor {
    const node = new TransformNode('gizmo-anchor', this.#scene);
    const place = () => {
      mesh.computeWorldMatrix(true);
      node.position.copyFrom(mesh.getBoundingInfo().boundingBox.centerWorld);
      // Turned as the body is, as a gizmo on the mesh itself would be.
      node.rotationQuaternion = turnOf(mesh);
      node.computeWorldMatrix(true);
    };
    place();
    const follow = this.#scene.onBeforeRenderObservable.add(() => this.#drag === undefined && place());
    return { node, mesh, offset: node.position.subtract(mesh.position), follow };
  }

  #unanchor(): void {
    const anchor = this.#anchor;
    if (anchor) {
      this.#gizmos?.gizmos.positionGizmo?.attachedNode === anchor.node && this.#gizmos.attachToNode(null);
      this.#scene.onBeforeRenderObservable.remove(anchor.follow);
      anchor.node.dispose();
      this.#anchor = undefined;
    }
  }

  /** Where the move gizmo on an item stands, in the world; undefined when none is. */
  get gizmoAt(): Model.Vec3 | undefined {
    return this.#anchor && vec3(this.#anchor.node.position);
  }

  /** Where the parts' handle stands, in the world; undefined when it is not shown. */
  get handle(): Model.Vec3 | undefined {
    return this.#handle && vec3(this.#handle.node.position);
  }

  /** The direction the parts' handle's up arrow points, in the world; undefined when it is not shown. */
  get handleUp(): Model.Vec3 | undefined {
    return this.#handle && vec3(Vector3.TransformNormal(Vector3.Up(), this.#handle.node.computeWorldMatrix(true)));
  }

  /** Hears each gizmo's drag once, however often it is put on an item or on the handle. */
  #observeGizmos(gizmos: GizmoManager): void {
    for (const gizmo of [gizmos.gizmos.positionGizmo, gizmos.gizmos.rotationGizmo, gizmos.gizmos.scaleGizmo]) {
      if (gizmo && !this.#observed.has(gizmo)) {
        this.#observed.add(gizmo);
        gizmo.onDragStartObservable.add(() => {
          this.#dragged = true;
          const attached = this.#gizmoMesh(gizmo);
          const anchor = this.#anchor;
          const anchored = anchor !== undefined && gizmo.attachedNode === anchor.node;
          if (anchored) {
            anchor.offset = anchor.node.position.subtract(anchor.mesh.position);
          }
          const handle = this.#handle;
          if (handle && gizmo.attachedNode === handle.node) {
            handle.dragging = true;
            handle.start = handle.node.position.clone();
            handle.free = handle.start.clone();
            handle.last = handle.start.clone();
          }
          if (attached) {
            attached.computeWorldMatrix(true);
            const position = attached.position.clone();
            const moving = [
              ...this.#group,
              ...[...this.#items].flatMap(([key, { surface }]) => (surface === attached ? [key] : [])),
            ];
            this.#drag = {
              position,
              rotation: (attached.rotationQuaternion?.toEulerAngles() ?? attached.rotation).clone(),
              turn: turnOf(attached),
              scaling: attached.scaling.clone(),
              free: position.clone(),
              last: position.clone(),
              corner: attached.getBoundingInfo().boundingBox.minimumWorld.subtract(position),
              extent: attached.getBoundingInfo().boundingBox.maximumWorld.subtract(position),
              others: this.itemBounds(moving),
              points: gizmo === gizmos.gizmos.positionGizmo ? this.inferencePoints(moving) : [],
              grab: anchored ? anchor.offset.clone() : Vector3.Zero(),
              group: this.#group.flatMap((other) => {
                const mesh = this.#items.get(other)?.surface;
                return mesh
                  ? [{ mesh, position: mesh.position.clone(), turn: turnOf(mesh), scaling: mesh.scaling.clone() }]
                  : [];
              }),
            };
          }
        });
        gizmo.onDragObservable.add(() => {
          const attached = this.#gizmoMesh(gizmo);
          const handle = this.#handle;
          if (handle?.dragging && gizmo.attachedNode === handle.node) {
            handle.on.move(this.#moveHandle(false));
          }
          if (attached && this.#drag) {
            gizmo === gizmos.gizmos.positionGizmo && this.#moveAnchored(attached, false);
            gizmo === gizmos.gizmos.scaleGizmo && this.#scaleTo(attached);
            this.#follow(attached);
          }
        });
        gizmo.onDragEndObservable.add(() => {
          const attached = this.#gizmoMesh(gizmo);
          const handle = this.#handle;
          if (handle?.dragging && gizmo.attachedNode === handle.node) {
            const delta = this.#moveHandle(true);
            handle.dragging = false;
            handle.on.end(delta);
          }
          const group: Record<string, WorldTransform> = {};
          if (attached && this.#drag) {
            gizmo === gizmos.gizmos.positionGizmo ? this.#moveAnchored(attached, true) : this.#land(attached);
            this.#follow(attached);
            this.snapFaces([]);
            this.showInference(undefined);
            for (const other of this.#group) {
              const mesh = this.#items.get(other)?.surface;
              mesh && (group[other] = worldTransform(mesh));
            }
          }
          this.#drag = undefined;
          attached && this.#gizmoEnd?.(worldTransform(attached), group);
        });
      }
    }
  }

  /**
   * Shows the single-axis arrow of an extrusion at `point`, along the face's axis-aligned `normal` in that axis's colour,
   * or hides it when `at` is undefined.
   */
  showFaceArrow(at?: { point: Model.Vec3; normal: Model.Vec3 }): void {
    const direction = at && `${at.normal.x},${at.normal.y},${at.normal.z}`;
    if (this.#arrow && this.#arrow.direction !== direction) {
      this.#arrow.gizmo.dispose();
      this.#arrow.node.dispose();
      this.#arrow = undefined;
    }
    if (at && direction) {
      if (!this.#arrow) {
        const axis = at.normal.x !== 0 ? 'x' : at.normal.y !== 0 ? 'y' : 'z';
        const node = new TransformNode('face-arrow', this.#scene);
        const gizmo = new AxisDragGizmo(
          new Vector3(at.normal.x, at.normal.y, at.normal.z),
          Color3.FromHexString(AXIS_COLORS[axis]),
          this.#utilityLayers().normal,
        );
        gizmo.updateGizmoRotationToMatchAttachedMesh = false;
        gizmo.dragBehavior.enabled = false;
        gizmo.attachedNode = node;
        this.#arrow = { gizmo, node, direction };
      }
      this.#arrow.node.position.set(at.point.x, at.point.y, at.point.z);
    }
    this.#updateLoop();
  }

  /** Where the face arrow stands and the way it points; undefined when it is hidden. */
  get faceArrow(): { point: Model.Vec3; normal: Model.Vec3 } | undefined {
    const arrow = this.#arrow;
    if (!arrow) {
      return undefined;
    }
    const [x = 0, y = 0, z = 0] = arrow.direction.split(',').map(Number);
    return { point: vec3(arrow.node.position), normal: { x, y, z } };
  }

  /** Whether a pixel (CSS pixels from the canvas's top left) is on a gizmo or the face arrow, which take its press. */
  overGizmo(screen: { x: number; y: number }): boolean {
    const layers = this.#layers;
    return (
      layers !== undefined &&
      [layers.normal, layers.depth].some((layer) => layer.utilityLayerScene.pick(screen.x, screen.y)?.hit === true)
    );
  }

  /** The middle of the side of item `key` that the axis-aligned `normal` points out of, in world coordinates. */
  faceCenter(key: string, normal: Model.Vec3): Model.Vec3 | undefined {
    const box = this.bounds(key);
    if (!box) {
      return undefined;
    }
    const middle = (axis: 'x' | 'y' | 'z') =>
      normal[axis] > 0 ? box.max[axis] : normal[axis] < 0 ? box.min[axis] : (box.min[axis] + box.max[axis]) / 2;
    return { x: middle('x'), y: middle('y'), z: middle('z') };
  }

  /** Item `key`'s world bounding box; undefined when it is not drawn. */
  bounds(key: string): { min: Model.Vec3; max: Model.Vec3 } | undefined {
    const mesh = this.#items.get(key)?.surface;
    if (!mesh) {
      return undefined;
    }
    mesh.computeWorldMatrix(true);
    const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
    return { min: vec3(minimumWorld), max: vec3(maximumWorld) };
  }

  /**
   * Item `key`'s triangles in world coordinates, as it stands: what a face's outline is read from. A solid's are all of
   * them, an erased face's included, since its parts are the closed solid's. Undefined when it is not drawn.
   */
  worldMesh(key: string): MeshData | undefined {
    const meshes = this.#items.get(key);
    const surface = meshes?.surface;
    const positions = meshes?.data?.positions ?? surface?.getVerticesData('position');
    const indices = meshes?.data?.indices ?? surface?.getIndices();
    if (!surface || !positions || !indices) {
      return undefined;
    }
    const world = surface.computeWorldMatrix(true);
    const placed = new Float32Array(positions.length);
    const point = new Vector3();
    for (let offset = 0; offset + 2 < positions.length; offset += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        positions[offset],
        positions[offset + 1],
        positions[offset + 2],
        world,
        point,
      );
      placed.set([point.x, point.y, point.z], offset);
    }
    return { positions: placed, indices: Uint32Array.from(indices) };
  }

  /**
   * A world point (or, as `'normal'`, a face's outward direction) in item `key`'s own coordinates, those its surface's
   * triangles are in and a score across its face is stored in. Undefined when the item is not drawn.
   */
  toOwn(key: string, value: Model.Vec3, as: 'point' | 'normal' = 'point'): Model.Vec3 | undefined {
    const surface = this.#items.get(key)?.surface;
    if (!surface) {
      return undefined;
    }
    const world = surface.computeWorldMatrix(true);
    const given = new Vector3(value.x, value.y, value.z);
    // A normal goes by the transpose of the matrix that takes points the other way, so a resized face keeps its own.
    return vec3(
      as === 'point'
        ? Vector3.TransformCoordinates(given, Matrix.Invert(world))
        : Vector3.TransformNormal(given, Matrix.Transpose(world)).normalize(),
    );
  }

  /** The inverse of {@link toOwn}: a point or a face's direction of item `key`'s own, in the world. */
  toWorld(key: string, value: Model.Vec3, as: 'point' | 'normal' = 'point'): Model.Vec3 | undefined {
    const surface = this.#items.get(key)?.surface;
    if (!surface) {
      return undefined;
    }
    const world = surface.computeWorldMatrix(true);
    const given = new Vector3(value.x, value.y, value.z);
    return vec3(
      as === 'point'
        ? Vector3.TransformCoordinates(given, world)
        : Vector3.TransformNormal(given, Matrix.Transpose(Matrix.Invert(world))).normalize(),
    );
  }

  /** The lines scored across items' faces as drawn, by key: each one's points in the world. */
  get scores(): Record<string, Model.Vec3[]> {
    return Object.fromEntries(
      [...this.#scores].map(([key, { line, surface }]) => {
        const world = surface.computeWorldMatrix(true);
        const positions = line.getVerticesData('position') ?? [];
        const points: Model.Vec3[] = [];
        for (let offset = 0; offset + 2 < positions.length; offset += 3) {
          points.push(
            vec3(
              Vector3.TransformCoordinatesFromFloatsToRef(
                positions[offset],
                positions[offset + 1],
                positions[offset + 2],
                world,
                new Vector3(),
              ),
            ),
          );
        }
        return [key, points];
      }),
    );
  }

  /**
   * Draws a line being drawn through `points` (in the world) over the bodies, in `color` (a world axis's, where the
   * line is held to one) or else the snap colour; none clears it.
   */
  showLine(points: readonly Model.Vec3[] | undefined, color: string = this.#snapColor): void {
    const shown = this.#guideLine;
    if (
      shown?.points.length === (points?.length ?? 0) &&
      (shown?.points ?? []).every((point, index) => points !== undefined && sameVec(point, points[index])) &&
      (shown === undefined || shown.color === color)
    ) {
      return;
    }
    // A line of as many points is moved rather than made anew: a new mesh draws nothing until its shader is ready.
    const instance = shown && points && shown.points.length === points.length ? shown.mesh : undefined;
    instance || shown?.mesh.dispose();
    this.#guideLine = undefined;
    if (points && points.length >= 2) {
      const mesh = CreateLines(
        'guide-line',
        { points: points.map(({ x, y, z }) => new Vector3(x, y, z)), updatable: true, instance },
        this.#scene,
      );
      mesh.color = Color3.FromHexString(color);
      mesh.isPickable = false;
      mesh.renderingGroupId = OVERLAY_GROUP;
      this.#guideLine = { points: points.map((point) => ({ ...point })), mesh, color };
    }
    this.#redrawWhenReady();
  }

  /** The line being drawn, if any: its points in the world and its colour. */
  get guideLine(): { points: Model.Vec3[]; color: string } | undefined {
    return (
      this.#guideLine && { points: this.#guideLine.points.map((point) => ({ ...point })), color: this.#guideLine.color }
    );
  }

  /**
   * The world bounds of every item drawn but those in `exclude` and the parts and frames nested with them, which move
   * with them or wrap them: what a moving item's sides are held flush against.
   */
  itemBounds(exclude: readonly string[] = []): Record<string, Box> {
    return Object.fromEntries(
      [...this.#items.keys()].flatMap((key) => {
        const box = related(key, exclude) ? undefined : this.bounds(key);
        return box ? [[key, box]] : [];
      }),
    );
  }

  /** Shows the faces of other items a move or extrusion is flush with, in the snap colour; none clears them. */
  snapFaces(faces: readonly FaceRef[]): void {
    const same =
      faces.length === this.#snapFaces.length &&
      faces.every(({ key, normal }, index) => {
        const shown = this.#snapFaces[index]?.face;
        return shown?.key === key && sameVec(shown.normal, normal);
      });
    if (same) {
      return;
    }
    this.#clearSnapFaces();
    this.#snapFaces = faces.flatMap((face) => {
      const bounds = this.#faceBounds(face.key, face.normal);
      if (!bounds) {
        return [];
      }
      const fill = this.#facePane(`snap-${face.key}`, bounds, face.normal, 0.3, this.#snapColor);
      const line = CreateLines(
        `snap-line-${face.key}`,
        { points: [...bounds.corners, bounds.corners[0]] },
        this.#scene,
      );
      line.color = Color3.FromHexString(this.#snapColor);
      line.isPickable = false;
      line.renderingGroupId = OVERLAY_GROUP;
      return [{ face: { key: face.key, normal: { ...face.normal } }, fill, line }];
    });
    this.#view && this.#scene.render();
  }

  /** Marks the point a drag is held on in the snap colour; none clears it. */
  snapPoint(point: Model.Vec3 | undefined): void {
    if (point && this.#snapPoint && sameVec(point, this.#snapPoint.point)) {
      return;
    }
    // The point's material is its own, which a mesh's dispose leaves alive.
    this.#snapPoint?.mesh.dispose(false, true);
    this.#snapPoint = undefined;
    if (point) {
      // A fixed size on screen, however far the point is.
      const pixels = this.#view ? this.#pixelsPerUnit(new Vector3(point.x, point.y, point.z), Vector3.Right()) : 0;
      const diameter = pixels > 0 ? SNAP_POINT_PX / pixels : 0.1;
      const mesh = CreateSphere('snap-point', { diameter, segments: 8 }, this.#scene);
      mesh.position.set(point.x, point.y, point.z);
      const material = new StandardMaterial('snap-point', this.#scene);
      material.emissiveColor = Color3.FromHexString(this.#snapColor);
      material.disableLighting = true;
      mesh.material = material;
      mesh.isPickable = false;
      // Drawn over the bodies, so a point on a hidden corner still shows.
      mesh.renderingGroupId = OVERLAY_GROUP;
      this.#snapPoint = { point: { ...point }, mesh };
    }
    this.#redrawWhenReady();
  }

  /** Draws a frame now and another once the scene's shaders are ready, which a mesh made for this frame waits on. */
  #redrawWhenReady(): void {
    if (this.#view) {
      this.#scene.render();
      this.#scene.executeWhenReady(() => this.#scene.render());
    }
  }

  /** The point marked as held, if any. */
  get snappedPoint(): Model.Vec3 | undefined {
    return this.#snapPoint && { ...this.#snapPoint.point };
  }

  /** Draws the world `axis` through `origin` that a drag is held to, in that axis's colour; none clears it. */
  showAxisGuide(guide: { origin: Model.Vec3; axis: 'x' | 'y' | 'z' } | undefined): void {
    const shown = this.#axisGuide;
    if (guide && shown && shown.axis === guide.axis && sameVec(shown.origin, guide.origin)) {
      return;
    }
    shown?.mesh.dispose();
    this.#axisGuide = undefined;
    if (guide) {
      const { origin, axis } = guide;
      const reach = (sign: number) =>
        new Vector3(
          origin.x + (axis === 'x' ? sign * GUIDE_REACH : 0),
          origin.y + (axis === 'y' ? sign * GUIDE_REACH : 0),
          origin.z + (axis === 'z' ? sign * GUIDE_REACH : 0),
        );
      const mesh = CreateLines('axis-guide', { points: [reach(-1), reach(1)] }, this.#scene);
      mesh.color = Color3.FromHexString(AXIS_COLORS[axis]);
      mesh.isPickable = false;
      mesh.renderingGroupId = OVERLAY_GROUP;
      this.#axisGuide = { origin: { ...origin }, axis, mesh };
    }
    this.#view && this.#scene.render();
  }

  /** The axis a drag is held to, where it is drawn through and its colour; undefined when none is. */
  get axisGuide(): { origin: Model.Vec3; axis: 'x' | 'y' | 'z'; color: string } | undefined {
    const guide = this.#axisGuide;
    return guide && { origin: { ...guide.origin }, axis: guide.axis, color: AXIS_COLORS[guide.axis] };
  }

  /**
   * The points a drag held to one direction may be inferred from: the corners of every item drawn but those in
   * `exclude`, and the two ends of each drawn edge. A face offers none of its own, since its corners are its edges'
   * ends.
   */
  inferencePoints(exclude: readonly string[] = []): Model.Vec3[] {
    return [...this.#items].flatMap(([key, { surface, sketch, data }]) => {
      if (related(key, exclude) || !surface.isEnabled()) {
        return [];
      }
      // Reading a solid's corners welds all its triangles, so they are read again only once it is redrawn or moved.
      const positions = data?.positions ?? surface.getVerticesData('position');
      const placed = surface.computeWorldMatrix(true).asArray().join();
      const cached = this.#inferencePoints.get(key);
      if (cached && cached.positions === positions && cached.placed === placed) {
        return cached.points;
      }
      const mesh = sketch && !('line' in sketch) ? undefined : this.worldMesh(key);
      // An edge's item is one degenerate triangle over its two ends.
      const points = !mesh
        ? []
        : sketch
          ? [0, 3].map((offset) => ({
              x: mesh.positions[offset],
              y: mesh.positions[offset + 1],
              z: mesh.positions[offset + 2],
            }))
          : meshPoints(mesh);
      this.#inferencePoints.set(key, { positions, placed, points });
      return points;
    });
  }

  /**
   * Marks the point a drag held to one direction is inferred from, in the snap colour, with a dashed guide from it to
   * `to`, the point of what is dragged that it lands; none clears both.
   */
  showInference(inference: { point: Model.Vec3; to: Model.Vec3 } | undefined): void {
    const shown = this.#inference;
    // With none shown the snap point is another guide's, which clearing nothing must leave.
    if (inference ? shown && sameVec(shown.point, inference.point) && sameVec(shown.to, inference.to) : !shown) {
      return;
    }
    shown?.mesh.dispose();
    this.#inference = undefined;
    this.snapPoint(inference?.point);
    if (inference) {
      const { point, to } = inference;
      const mesh = CreateDashedLines(
        'inference-guide',
        { points: [new Vector3(point.x, point.y, point.z), new Vector3(to.x, to.y, to.z)], dashNb: 24 },
        this.#scene,
      );
      mesh.color = Color3.FromHexString(this.#snapColor);
      mesh.isPickable = false;
      mesh.renderingGroupId = OVERLAY_GROUP;
      this.#inference = { point: { ...point }, to: { ...to }, mesh };
    }
    this.#redrawWhenReady();
  }

  /** The point a drag is inferred from and where its guide ends, if one is shown. */
  get inferred(): { point: Model.Vec3; to: Model.Vec3 } | undefined {
    const shown = this.#inference;
    return shown && { point: { ...shown.point }, to: { ...shown.to } };
  }

  /** Where a world point is on the canvas, in CSS pixels from its top left, as `pick` takes one. */
  #toScreen(point: Model.Vec3): { x: number; y: number } | undefined {
    const scaling = this.#engine.getHardwareScalingLevel();
    const viewport = {
      width: this.#engine.getRenderWidth() * scaling,
      height: this.#engine.getRenderHeight() * scaling,
    };
    return this.#view ? project(this.#view, viewport, point) : undefined;
  }

  /** The faces shown as flush with a move, in the colour they are drawn in. */
  get snapped(): (FaceRef & { color: string })[] {
    return this.#snapFaces.map(({ face }) => ({ ...face, color: this.#snapColor }));
  }

  /** Changes the snap colour, e.g. when the theme does. */
  setSnapColor(color: string): void {
    if (color === this.#snapColor) {
      return;
    }
    this.#snapColor = color;
    const faces = this.#snapFaces.map(({ face }) => face);
    this.#clearSnapFaces();
    this.snapFaces(faces);
    const point = this.#snapPoint?.point;
    this.#snapPoint?.mesh.dispose();
    this.#snapPoint = undefined;
    point && this.snapPoint(point);
  }

  /** The plane the grid is drawn on and a pick off every item lands on. */
  get plane(): WorkPlane {
    return this.#plane;
  }

  /** Moves the work plane: the grid is drawn on it, and a pick off every item meets it. */
  setPlane(plane: WorkPlane): void {
    this.#plane = plane;
    this.#placeGrid();
    this.#redraw();
  }

  /** The gizmos' layers, made the first time a gizmo shows. */
  #utilityLayers(): { normal: UtilityLayerRenderer; depth: UtilityLayerRenderer } {
    this.#layers ??= {
      normal: new UtilityLayerRenderer(this.#scene),
      depth: new UtilityLayerRenderer(this.#scene),
    };
    this.#layers.depth.utilityLayerScene.autoClearDepthAndStencil = false;
    return this.#layers;
  }

  /** Draws every frame while a gizmo or the face arrow shows, so a drag or a hover shows; otherwise only on change. */
  #updateLoop(): void {
    const wanted = this.#gizmoOn || this.#arrow !== undefined;
    if (wanted && !this.#looping) {
      this.#looping = true;
      this.#engine.runRenderLoop(() => this.#scene.render());
    } else if (!wanted && this.#looping) {
      // Stopping the loop stops every function it runs, a settling one too.
      this.#engine.stopRenderLoop();
      this.#looping = false;
      this.#settling = false;
      // The loop's last frame still shows the gizmo or arrow just taken away, and a still view keeps it until it draws.
      this.#redraw();
    }
  }

  /** Lays the grid on the work plane: its lines are drawn on y = 0, so they turn from +y to the plane's normal. */
  #placeGrid(): void {
    const grid = this.#grid;
    if (!grid) {
      return;
    }
    const { origin, normal } = this.#plane;
    grid.position.set(origin.x, origin.y, origin.z);
    grid.rotationQuaternion = new Quaternion();
    Quaternion.FromUnitVectorsToRef(
      Vector3.Up(),
      new Vector3(normal.x, normal.y, normal.z).normalize(),
      grid.rotationQuaternion,
    );
  }

  /** Whether the scale gizmo offers its per-axis handles, as well as the even one. */
  get scaleAxes(): boolean | undefined {
    const scale = this.#gizmos?.gizmos.scaleGizmo;
    return scale ? [scale.xGizmo, scale.yGizmo, scale.zGizmo].every((axis) => axis.isEnabled) : undefined;
  }

  /** Whether a gizmo is being dragged, so the pointer's release is the drag's rather than a click. */
  get dragging(): boolean {
    return this.#gizmos?.isDragging ?? false;
  }

  /**
   * Whether a gizmo was dragged since the last call: Babylon ends the drag before the pointer's release reaches the host,
   * so `dragging` alone would read a short drag as a click.
   */
  takeDrag(): boolean {
    const dragged = this.#dragged;
    this.#dragged = false;
    return dragged;
  }

  /** The layer this renderer's gizmos draw on. */
  get gizmoLayer(): UtilityLayerRenderer | undefined {
    return this.#layers?.normal;
  }

  dispose(): void {
    this.#unanchor();
    this.#clearBoxes();
    this.#clearSnapFaces();
    this.#snapPoint?.mesh.dispose(false, true);
    this.#snapPoint = undefined;
    this.#axisGuide?.mesh.dispose();
    this.#axisGuide = undefined;
    this.#inference?.mesh.dispose();
    this.#inference = undefined;
    this.#guideLine?.mesh.dispose();
    this.#guideLine = undefined;
    this.#scores.forEach(({ line }) => line.dispose());
    this.#scores.clear();
    this.#partSelection = undefined;
    this.#faceHover = undefined;
    this.#drawFace();
    this.#drawParts();
    this.#partMaterial?.dispose();
    this.#partMaterial = undefined;
    this.#highlight.dispose();
    this.showFaceArrow(undefined);
    this.attachHandle(undefined);
    this.#gizmos?.dispose();
    this.#layers?.normal.dispose();
    this.#layers?.depth.dispose();
    this.#looping && this.#engine.stopRenderLoop();
    this.#release(Date.now() + DECODE_WAIT);
  }

  /** Babylon draws the decoded PBR lookup texture with its scene once a shader compiles, so the scene outlives the decode. */
  #release(deadline: number): void {
    const lookup = this.#scene.environmentBRDFTexture;
    if (lookup && !lookup.isReady() && Date.now() < deadline) {
      setTimeout(() => this.#release(deadline), DECODE_POLL);
      return;
    }
    this.#scene.dispose();
    this.#engine.dispose();
  }

  // The gizmos move freely, as a 2D drag does: `#moveTo` holds a move near the grid and lands it, `#land` a turn or scale.
  #applySnap(): void {
    const gizmos = this.#gizmos?.gizmos;
    gizmos?.positionGizmo && (gizmos.positionGizmo.snapDistance = 0);
    gizmos?.rotationGizmo && (gizmos.rotationGizmo.snapDistance = 0);
    gizmos?.scaleGizmo && (gizmos.scaleGizmo.snapDistance = 0);
  }

  /**
   * Puts a mesh the move gizmo is dragging where the pointer has taken it, held flush on a side of another item or its
   * box's low corner on a grid line that it passes within `DETENT_PX` of (`snapSides`), or landed so when `landing`; only
   * the axes the drag moved along are held, and the sides it is flush with are shown.
   */
  #moveTo(mesh: AbstractMesh, landing: boolean): void {
    const drag = this.#drag;
    if (!drag) {
      return;
    }
    // The gizmo moved the mesh on from where it was last put; the pointer alone would have moved it as far.
    drag.free.addInPlace(mesh.position.subtract(drag.last));
    const step = this.gizmoSnap.move;
    const target = drag.free.clone();
    const flush: FaceRef[] = [];
    // An arrow drags along one axis alone, which a point the pointer is near infers ahead of the grid and the sides.
    const moved = (['x', 'y', 'z'] as const).filter((axis) => Math.abs(drag.free[axis] - drag.position[axis]) > 1e-6);
    const [along] = moved;
    const inferred =
      this.#snap && moved.length === 1 && along
        ? inferAlong({
            points: drag.points,
            screen: { x: this.#scene.pointerX, y: this.#scene.pointerY },
            toScreen: (point) => this.#toScreen(point),
            // The point the gizmo grabs is what lands on the inferred point.
            origin: vec3(drag.position.add(drag.grab)),
            direction: { x: along === 'x' ? 1 : 0, y: along === 'y' ? 1 : 0, z: along === 'z' ? 1 : 0 },
            radius: DETENT_PX,
          })
        : undefined;
    if (inferred && along) {
      target[along] = drag.position[along] + inferred.along;
    }
    for (const axis of ['x', 'y', 'z'] as const) {
      if (this.#snap && !(inferred && axis === along) && Math.abs(drag.free[axis] - drag.position[axis]) > 1e-6) {
        const direction = new Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
        const pixels = this.#pixelsPerUnit(mesh.getAbsolutePosition(), direction);
        const { delta, face } = snapSides({
          sides: [drag.free[axis] + drag.corner[axis], drag.free[axis] + drag.extent[axis]],
          axis,
          boxes: drag.others,
          step,
          detent: pixels > 0 ? DETENT_PX / pixels : 0,
          landing,
        });
        target[axis] += delta;
        face && flush.push(face);
      }
    }
    mesh.position.copyFrom(target);
    // The gizmo adds its next step to the world matrix, which would otherwise still hold the unheld position.
    mesh.computeWorldMatrix(true);
    drag.last = target;
    this.snapFaces(flush);
    this.showInference(inferred && { point: inferred.point, to: vec3(target.add(drag.grab)) });
  }

  /** The item's mesh a gizmo moves, turns or scales: the one it is on, or the one its anchor stands for. */
  #gizmoMesh(gizmo: { attachedMesh: AbstractMesh | null; attachedNode: unknown }): AbstractMesh | undefined {
    const anchor = this.#anchor;
    return gizmo.attachedMesh ?? (anchor && gizmo.attachedNode === anchor.node ? anchor.mesh : undefined);
  }

  /**
   * `#moveTo` for a mesh whose gizmo stands on its anchor: the mesh is put where the anchor has been dragged, held as
   * `#moveTo` holds it, and the anchor put back on the mesh's middle, where the gizmo is then drawn.
   */
  #moveAnchored(mesh: AbstractMesh, landing: boolean): void {
    const anchor = this.#anchor;
    if (!anchor || anchor.mesh !== mesh) {
      this.#moveTo(mesh, landing);
      return;
    }
    mesh.position.copyFrom(anchor.node.position.subtract(anchor.offset));
    this.#moveTo(mesh, landing);
    anchor.node.position.copyFrom(mesh.position.add(anchor.offset));
    // The gizmo adds its next step to the world matrix, which would otherwise still hold the unheld position.
    anchor.node.computeWorldMatrix(true);
  }

  /**
   * Puts the parts' handle where the pointer has taken it and gives how far that is from where its drag began: along
   * each of its own axes it moved on, held on a whole step of the grid that it passes within `DETENT_PX` of, or landed
   * on the nearest when `landing`, so corners that stood on the grid stay on it where the handle stands upright.
   */
  #moveHandle(landing: boolean): Model.Vec3 {
    const handle = this.#handle;
    if (!handle) {
      return { x: 0, y: 0, z: 0 };
    }
    const { node } = handle;
    handle.free.addInPlace(node.position.subtract(handle.last));
    const step = this.gizmoSnap.move;
    const target = handle.free.clone();
    const turn = node.computeWorldMatrix(true);
    const travelled = handle.free.subtract(handle.start);
    for (const axis of [Vector3.Right(), Vector3.Up(), Vector3.Forward()]) {
      // The handle's own axis in the world: its arrows are what the pointer drags along.
      const direction = Vector3.TransformNormal(axis, turn).normalize();
      const travel = Vector3.Dot(travelled, direction);
      if (step > 0 && Math.abs(travel) > 1e-6) {
        const pixels = this.#pixelsPerUnit(node.getAbsolutePosition(), direction);
        const held = snapTo(travel, step);
        if (landing || (pixels > 0 && Math.abs(held - travel) * pixels <= DETENT_PX)) {
          target.addInPlace(direction.scale(held - travel));
        }
      }
    }
    node.position.copyFrom(target);
    // The gizmo adds its next step to the world matrix, which would otherwise still hold the unheld position.
    node.computeWorldMatrix(true);
    handle.last = target;
    return vec3(target.subtract(handle.start));
  }

  /**
   * Sizes a mesh the scale gizmo is dragging by how far its handle has gone, so the side it pulls follows the handle;
   * the gizmo's own step multiplies the size on every move, which compounds.
   */
  #scaleTo(mesh: AbstractMesh): void {
    const drag = this.#drag;
    const pull = drag?.pull;
    if (!drag || !pull) {
      return;
    }
    const half = mesh.getBoundingInfo().boundingBox.extendSize;
    // An axis's scale once its half-length, in the mesh's own frame, is the handle's travel longer.
    const grown = (axis: 'x' | 'y' | 'z') => {
      const from = drag.scaling[axis];
      const to = Math.abs(from) + pull.distance / (half[axis] > 0 ? half[axis] : 0.5);
      return (from < 0 ? -1 : 1) * Math.max(to, MIN_GIZMO_SCALE);
    };
    mesh.scaling.copyFrom(drag.scaling);
    if (pull.handle === 'even') {
      // The even handle travels up the mesh's own y, and the other axes keep their proportion to it.
      mesh.scaling.scaleInPlace(drag.scaling.y === 0 ? 1 : grown('y') / drag.scaling.y);
    } else {
      mesh.scaling[pull.handle] = grown(pull.handle);
    }
    mesh.computeWorldMatrix(true);
  }

  /** Carries the group along by the move, turn and scale the gizmo has given `lead` since the drag began. */
  #follow(lead: AbstractMesh): void {
    const drag = this.#drag;
    if (!drag || drag.group.length === 0) {
      return;
    }
    const moved = lead.position.subtract(drag.position);
    const turned = turnOf(lead).multiply(Quaternion.Inverse(drag.turn));
    const scaled = new Vector3(
      lead.scaling.x / drag.scaling.x,
      lead.scaling.y / drag.scaling.y,
      lead.scaling.z / drag.scaling.z,
    );
    for (const { mesh, position, turn, scaling } of drag.group) {
      mesh.position.copyFrom(position.add(moved));
      mesh.rotationQuaternion = turned.multiply(turn);
      mesh.scaling.copyFrom(scaling.multiply(scaled));
      mesh.computeWorldMatrix(true);
    }
  }

  /** Lands a turn or a scale the gizmo has ended on the step nearest it, for each component the drag changed. */
  #land(mesh: AbstractMesh): void {
    const drag = this.#drag;
    const { rotate, scale } = this.gizmoSnap;
    if (!drag) {
      return;
    }
    const changed = (from: Vector3, to: Vector3, step: number) =>
      new Vector3(
        Math.abs(to.x - from.x) > 1e-6 ? snapTo(to.x, step) : to.x,
        Math.abs(to.y - from.y) > 1e-6 ? snapTo(to.y, step) : to.y,
        Math.abs(to.z - from.z) > 1e-6 ? snapTo(to.z, step) : to.z,
      );
    if (rotate > 0 && mesh.rotationQuaternion) {
      const rotation = changed(drag.rotation, mesh.rotationQuaternion.toEulerAngles(), radians(rotate));
      mesh.rotationQuaternion = Quaternion.FromEulerVector(rotation);
    }
    if (scale > 0) {
      const scaling = changed(drag.scaling, mesh.scaling, scale);
      // A size never lands on nothing.
      mesh.scaling.set(Math.max(scaling.x, scale), Math.max(scaling.y, scale), Math.max(scaling.z, scale));
    }
    mesh.computeWorldMatrix(true);
  }

  /** The CSS pixels one unit along `direction` spans on screen at `point`. */
  #pixelsPerUnit(point: Vector3, direction: Vector3): number {
    const width = this.#engine.getRenderWidth();
    const height = this.#engine.getRenderHeight();
    const transform = this.#scene.getTransformMatrix();
    const viewport = this.#camera.viewport.toGlobal(width, height);
    const from = Vector3.Project(point, Matrix.IdentityReadOnly, transform, viewport);
    const to = Vector3.Project(point.add(direction), Matrix.IdentityReadOnly, transform, viewport);
    return Math.hypot(to.x - from.x, to.y - from.y) * this.#engine.getHardwareScalingLevel();
  }

  /**
   * Draws a still view again after a guide shows or hides; a guide shown for the first time compiles its shader
   * asynchronously, so its first frame draws without it and the view draws again once it is ready.
   */
  #redraw(): void {
    if (!this.#view) {
      return;
    }
    this.#scene.render();
    this.#scene.executeWhenReady(() => this.#scene.render());
  }

  /** Whether the scene's materials and the selection outline's layer have compiled. */
  #ready(): boolean {
    return this.#scene.isReady() && this.#highlight.isLayerReady();
  }

  /**
   * Shaders compile asynchronously, so a still view's only frame can draw before its materials or outline are ready:
   * draws frames until they are (at least `minFrames`, as an outline's per-mesh effect compiles on the frame that first
   * draws it), then stops; a running gizmo loop draws them anyway.
   */
  #settle(minFrames = 0): void {
    if (this.#settling || this.#looping || (minFrames === 0 && this.#ready())) {
      return;
    }
    this.#settling = true;
    let frames = 0;
    const step = () => {
      this.#scene.render();
      frames++;
      if ((frames >= minFrames && this.#ready()) || frames > SETTLE_FRAMES) {
        this.#engine.stopRenderLoop(step);
        this.#settling = false;
      }
    };
    this.#engine.runRenderLoop(step);
  }

  #outline(): void {
    const color = Color3.FromHexString(this.#selection);
    for (const [key, meshes] of this.#items) {
      const { surface } = meshes;
      // A sketch's edge or face is marked in itself: a silhouette and a box are a body's.
      if (meshes.sketch) {
        this.#paintSketch(key, meshes);
        continue;
      }
      const selected = this.#selected.has(key) || this.#inSelectedGroup(key);
      if (selected && !this.#highlight.hasMesh(surface)) {
        this.#excluded.delete(surface);
        this.#highlight.removeExcludedMesh(surface);
        this.#highlight.addMesh(surface, color);
      } else if (!selected && this.#highlight.hasMesh(surface)) {
        this.#highlight.removeMesh(surface);
        this.#exclude(surface);
      }
    }
    // A box is moved and sized to bounds that change, never rebuilt: a new box is not drawn until its material is ready,
    // so one rebuilt on every frame of a drag flickers.
    for (const [key, box] of this.#boxes) {
      if (this.#boxed(key).length === 0 || !this.#selected.has(key) || !box.mesh.color.equals(color)) {
        box.mesh.dispose();
        this.#boxes.delete(key);
      }
    }
    for (const key of this.#selected) {
      if (this.#boxed(key).length > 0 && !this.#boxes.has(key)) {
        this.#boxes.set(key, this.#createBox(key, color));
      }
    }
    this.#fitBoxes();
  }

  /** Whether the item is drawn for a selected group: a group has no mesh, and its members are keyed under it. */
  #inSelectedGroup(key: string): boolean {
    for (const selected of this.#selected) {
      if (!this.#items.has(selected) && key.startsWith(`${selected}/`)) {
        return true;
      }
    }
    return false;
  }

  /** The meshes a selected key's box goes round: the item's own, or a group's members'. */
  #boxed(key: string): AbstractMesh[] {
    const own = this.#items.get(key);
    if (own) {
      // A sketch's edge or face is marked in itself, so it has no box.
      return own.sketch ? [] : [own.surface];
    }
    return [...this.#items].flatMap(([member, { surface }]) => (member.startsWith(`${key}/`) ? [surface] : []));
  }

  /** Puts each selection box on its item's bounds as they now are. */
  #fitBoxes(): void {
    for (const [key, box] of this.#boxes) {
      fitBox(box, this.#boxed(key));
    }
  }

  /** A thin wire box for an item's world-aligned bounds, drawn apart from the outline (which only meshes take). */
  #createBox(key: string, color: Color3): SelectionBox {
    const edges: [number, number, number, number, number, number][] = [
      [0, 0, 0, 1, 0, 0],
      [0, 1, 0, 1, 1, 0],
      [0, 0, 1, 1, 0, 1],
      [0, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 1, 0],
      [1, 0, 0, 1, 1, 0],
      [0, 0, 1, 0, 1, 1],
      [1, 0, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 1],
      [1, 0, 0, 1, 0, 1],
      [0, 1, 0, 0, 1, 1],
      [1, 1, 0, 1, 1, 1],
    ];
    const mesh = CreateLineSystem(
      `box-${key}`,
      { lines: edges.map(([x0, y0, z0, x1, y1, z1]) => [new Vector3(x0, y0, z0), new Vector3(x1, y1, z1)]) },
      this.#scene,
    );
    mesh.color = color;
    mesh.alpha = 0.8;
    mesh.isPickable = false;
    mesh.renderingGroupId = OVERLAY_GROUP;
    // Fitted to its item before it is drawn; bounds no item has, so the first fit always places it.
    return { mesh, min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
  }

  /**
   * The side of item `key`'s world-aligned bounds that `normal` (an axis) points out of, a little proud of it: its
   * centre, its two other extents and its corners in order round it.
   */
  #faceBounds(
    key: string,
    normal: Model.Vec3,
  ): { center: Vector3; width: number; height: number; corners: Vector3[] } | undefined {
    const surface = this.#items.get(key)?.surface;
    if (!surface) {
      return undefined;
    }
    surface.computeWorldMatrix(true);
    const { minimumWorld: min, maximumWorld: max } = surface.getBoundingInfo().boundingBox;
    const { x: nx, y: ny, z: nz } = normal;
    const size = max.subtract(min);
    const middle = min.add(max).scale(0.5);
    const lift = 0.002;
    const center = new Vector3(
      nx === 0 ? middle.x : (nx > 0 ? max.x : min.x) + nx * lift,
      ny === 0 ? middle.y : (ny > 0 ? max.y : min.y) + ny * lift,
      nz === 0 ? middle.z : (nz > 0 ? max.z : min.z) + nz * lift,
    );
    // A plane lies in x/y facing -z; its width and height are the face's two other extents.
    const [width, height] = nx !== 0 ? [size.z, size.y] : ny !== 0 ? [size.x, size.z] : [size.x, size.y];
    // Half the face's extent along each of the two axes it spans, so its corners go round it.
    const [across, up] =
      nx !== 0
        ? [new Vector3(0, 0, size.z / 2), new Vector3(0, size.y / 2, 0)]
        : ny !== 0
          ? [new Vector3(size.x / 2, 0, 0), new Vector3(0, 0, size.z / 2)]
          : [new Vector3(size.x / 2, 0, 0), new Vector3(0, size.y / 2, 0)];
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => center.add(across.scale(a)).add(up.scale(b)));
    return { center, width, height, corners };
  }

  /** A pane over a face's bounds in `color` (the selection's unless given), at `alpha`. */
  #facePane(
    name: string,
    bounds: { center: Vector3; width: number; height: number },
    normal: Model.Vec3,
    alpha: number,
    color = this.#selection,
  ): Mesh {
    const mesh = CreatePlane(
      name,
      { width: bounds.width, height: bounds.height, sideOrientation: Mesh.DOUBLESIDE },
      this.#scene,
    );
    mesh.position = bounds.center;
    mesh.rotation =
      normal.x !== 0
        ? new Vector3(0, Math.PI / 2, 0)
        : normal.y !== 0
          ? new Vector3(Math.PI / 2, 0, 0)
          : Vector3.Zero();
    const material = new StandardMaterial(name, this.#scene);
    material.emissiveColor = Color3.FromHexString(color);
    material.disableLighting = true;
    material.alpha = alpha;
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  }

  /**
   * A pane over the flat ring `ring` (in the world), a little proud of it, in the selection colour at `alpha`: its
   * mesh, the corners of an outline round it and its middle. Undefined for a ring that bounds nothing.
   */
  #ringPane(
    name: string,
    ring: readonly Model.Vec3[],
    normal: Model.Vec3,
    alpha: number,
  ): { mesh: Mesh; corners: Vector3[]; center: Vector3 } | undefined {
    const triangles = triangulate(ring, normal);
    const middle = ringCenter(ring, normal);
    if (triangles.length === 0 || !middle) {
      return undefined;
    }
    const lift = new Vector3(normal.x, normal.y, normal.z).normalize().scale(FACE_LIFT);
    const corners = ring.map(({ x, y, z }) => new Vector3(x, y, z).addInPlace(lift));
    const mesh = new Mesh(name, this.#scene);
    const vertices = new VertexData();
    vertices.positions = corners.flatMap(({ x, y, z }) => [x, y, z]);
    vertices.indices = triangles;
    vertices.applyToMesh(mesh);
    const material = new StandardMaterial(name, this.#scene);
    material.emissiveColor = Color3.FromHexString(this.#selection);
    material.disableLighting = true;
    material.alpha = alpha;
    // Seen from either side, as a pane over a side of the bounds is.
    material.backFaceCulling = false;
    mesh.material = material;
    mesh.isPickable = false;
    return {
      mesh,
      // The outline stands off the pane it goes round, which would stripe it where the two lie together.
      corners: corners.map((corner) => corner.add(lift)),
      center: new Vector3(middle.x, middle.y, middle.z).addInPlace(lift),
    };
  }

  /**
   * Each selected face as a translucent pane; the hovered one tinted faintly and outlined; all in the selection colour.
   * Drawn again with every list, since a pane over a side of the bounds follows the item as it moves and resizes.
   */
  #drawFace(): void {
    // Each pane made its own material, which disposing the mesh alone would leave in the scene.
    this.#faceMeshes.forEach(({ mesh }) => mesh.dispose(false, true));
    this.#faceHoverMesh?.fill.dispose(false, true);
    this.#faceHoverMesh?.line.dispose();
    this.#faceHoverMesh = undefined;
    const selection = this.#partSelection;
    const drawn = selection !== undefined && this.#items.has(selection.key);
    this.#faceMeshes = (drawn ? selection.marks.faces : []).flatMap(({ normal, ring }, index) => {
      // The first keeps the name a single selected face had; the rest are numbered after it.
      const name = index === 0 ? `face-${selection?.key}` : `face-${selection?.key}-${index}`;
      if (ring) {
        const pane = this.#ringPane(name, ring, normal, 0.35);
        return pane ? [{ mesh: pane.mesh, normal, center: pane.center }] : [];
      }
      const bounds = selection && this.#faceBounds(selection.key, normal);
      return bounds
        ? [{ mesh: this.#facePane(name, bounds, normal, 0.35), normal, center: bounds.center.clone() }]
        : [];
    });
    const hover = this.#faceHover;
    const ringed =
      hover?.ring && this.#items.has(hover.key)
        ? this.#ringPane(`face-hover-fill-${hover.key}`, hover.ring, hover.normal, 0.15)
        : undefined;
    const sided = hover && !hover.ring ? this.#faceBounds(hover.key, hover.normal) : undefined;
    const outlined = ringed
      ? { fill: ringed.mesh, corners: ringed.corners }
      : hover && sided
        ? { fill: this.#facePane(`face-hover-fill-${hover.key}`, sided, hover.normal, 0.15), corners: sided.corners }
        : undefined;
    if (hover && outlined) {
      const { fill } = outlined;
      const outline = [...outlined.corners, outlined.corners[0]];
      const line = CreateLines(`face-hover-${hover.key}`, { points: outline }, this.#scene);
      line.color = Color3.FromHexString(this.#selection);
      line.isPickable = false;
      // Drawn over the item, as the selection's box is, so no edge of it hides the outline.
      line.renderingGroupId = OVERLAY_GROUP;
      this.#faceHoverMesh = { fill, line, outline };
    }
  }

  /** The CSS pixels one world unit spans on screen at `point`, as the camera last posed shows it; 0 before any pose. */
  #pixelsAt(point: Model.Vec3): number {
    const scaling = this.#engine.getHardwareScalingLevel();
    const viewport = {
      width: this.#engine.getRenderWidth() * scaling,
      height: this.#engine.getRenderHeight() * scaling,
    };
    return this.#view ? (project(this.#view, viewport, point, 1)?.radius ?? 0) : 0;
  }

  /**
   * The opened item's selected edges as bars and its selected points as dots, in the selection colour and over the bodies, so a part on the far side still shows. Made anew only when the marks
   * change: a camera move resizes them (`#sizeParts`).
   */
  #drawParts(): void {
    this.#partMeshes.forEach(({ mesh }) => mesh.dispose());
    this.#partMeshes = [];
    const selection = this.#partSelection;
    this.#partsDrawn = selection !== undefined && this.#items.has(selection.key);
    if (!selection || !this.#partsDrawn) {
      return;
    }
    const material = (this.#partMaterial ??= new StandardMaterial('part', this.#scene));
    material.emissiveColor = Color3.FromHexString(this.#selection);
    material.disableLighting = true;
    const marked = (mesh: Mesh, at: Model.Vec3, pixels: number, length?: number) => {
      mesh.position.set(at.x, at.y, at.z);
      mesh.material = material;
      mesh.isPickable = false;
      mesh.renderingGroupId = OVERLAY_GROUP;
      this.#partMeshes.push({ mesh, at, pixels, ...(length === undefined ? {} : { length }) });
    };
    const bar = (name: string, [from, to]: readonly [Model.Vec3, Model.Vec3], pixels: number) => {
      const along = new Vector3(to.x - from.x, to.y - from.y, to.z - from.z);
      const length = along.length();
      if (!(length > 0)) {
        return;
      }
      // A unit bar along y, turned to lie along the edge; its length and width are set as it is sized.
      const mesh = CreateCylinder(name, { height: 1, diameter: 1, tessellation: 8 }, this.#scene);
      mesh.rotationQuaternion = Quaternion.FromUnitVectorsToRef(Vector3.Up(), along.normalize(), new Quaternion());
      marked(mesh, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 }, pixels, length);
    };
    const dot = (name: string, at: Model.Vec3, pixels: number) =>
      marked(CreateSphere(name, { diameter: 1, segments: 8 }, this.#scene), at, pixels);
    selection.marks.edges.forEach((ends, index) => bar(`part-edge-${index}`, ends, PART_EDGE_PX));
    selection.marks.points.forEach((at, index) => dot(`part-point-${index}`, at, PART_POINT_PX));
    const { hover } = selection.marks;
    hover.edge && bar('part-hover-edge', hover.edge, HOVER_EDGE_PX);
    hover.point && dot('part-hover-point', hover.point, HOVER_POINT_PX);
    this.#sizeParts();
  }

  /** Keeps each bar and dot its width on screen, however far it is; a tenth of a unit before the camera is posed. */
  #sizeParts(): void {
    for (const { mesh, at, pixels, length } of this.#partMeshes) {
      const scale = this.#pixelsAt(at);
      const width = scale > 0 ? pixels / scale : 0.1;
      mesh.scaling.set(width, length ?? width, width);
    }
  }

  #exclude(mesh: Mesh): void {
    if (this.#excluded.has(mesh) || this.#highlight.hasMesh(mesh)) {
      return;
    }
    this.#excluded.add(mesh);
    this.#highlight.addExcludedMesh(mesh);
    if (!this.#watched.has(mesh)) {
      this.#watched.add(mesh);
      mesh.onDisposeObservable.addOnce(() => {
        this.#excluded.delete(mesh);
        this.#highlight.removeExcludedMesh(mesh);
      });
    }
  }

  #clearSnapFaces(): void {
    this.#snapFaces.forEach(({ fill, line }) => {
      fill.dispose();
      line.dispose();
    });
    this.#snapFaces = [];
  }

  #clearBoxes(): void {
    this.#boxes.forEach(({ mesh }) => mesh.dispose());
    this.#boxes.clear();
  }

  #pose(camera: Model.Camera3D): void {
    const orbit = toOrbit(camera);
    // The target first: setting it recomputes the angles from the old position, which the pose then overwrites.
    this.#camera.target = new Vector3(orbit.target.x, orbit.target.y, orbit.target.z);
    this.#camera.alpha = orbit.alpha;
    this.#camera.beta = orbit.beta;
    this.#camera.radius = orbit.radius;
    this.#camera.fov = camera.fov;
    if (camera.projection === 'orthographic') {
      const half = orthoHalfHeight(camera);
      const aspect = this.#engine.getAspectRatio(this.#camera);
      this.#camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
      this.#camera.orthoTop = half;
      this.#camera.orthoBottom = -half;
      this.#camera.orthoLeft = -half * aspect;
      this.#camera.orthoRight = half * aspect;
    } else {
      this.#camera.mode = Camera.PERSPECTIVE_CAMERA;
    }
  }

  #createGrid(): LinesMesh {
    const { lines } = groundGrid({ extent: GRID_EXTENT, majorEvery: GRID_MAJOR_EVERY });
    const tint = this.#palette
      ? Color3.FromHexString(this.#palette.ground).scale(0.8)
      : Color3.FromHexString(this.#theme === 'presentation' ? '#8da2e0' : '#9aa1ad');
    const grid = CreateLineSystem(
      'grid',
      {
        lines: lines.map(({ axis, offset }) =>
          axis === 'x'
            ? [new Vector3(offset, 0, -GRID_EXTENT), new Vector3(offset, 0, GRID_EXTENT)]
            : [new Vector3(-GRID_EXTENT, 0, offset), new Vector3(GRID_EXTENT, 0, offset)],
        ),
        colors: lines.map(({ alpha }) => [tint.toColor4(alpha), tint.toColor4(alpha)]),
        useVertexAlpha: true,
      },
      this.#scene,
    );
    // A guide, not content: clicks land on what is above it, or on the ground point beneath.
    grid.isPickable = false;
    return grid;
  }

  /** Draws each item's triangle edges where hidden geometry shows, anew only for an item whose triangles changed. */
  #drawWires(): void {
    for (const [key, wire] of this.#wires) {
      if (!this.#hidden || this.#items.get(key)?.signature !== wire.signature) {
        wire.mesh.dispose();
        this.#wires.delete(key);
      }
    }
    if (!this.#hidden) {
      return;
    }
    for (const [key, { surface, data, signature }] of this.#items) {
      // A solid's are the closed solid's, so a face that is erased from what is drawn shows here.
      const positions = data?.positions ?? surface.getVerticesData('position');
      const indices = data?.indices ?? surface.getIndices();
      if (this.#wires.has(key) || !positions || !indices) {
        continue;
      }
      const corner = (index: number) => Vector3.FromArray(positions, index * 3);
      const seen = new Set<string>();
      const lines: Vector3[][] = [];
      for (let offset = 0; offset + 2 < indices.length; offset += 3) {
        const points = [0, 1, 2].map((step) => corner(indices[offset + step]));
        points.forEach((from, step) => {
          const to = points[(step + 1) % 3];
          // An edge two triangles share is drawn once, whichever way each runs it.
          const ends = [from, to].map(({ x, y, z }) => `${x},${y},${z}`).sort();
          const name = ends.join('|');
          if (!seen.has(name)) {
            seen.add(name);
            lines.push([from, to]);
          }
        });
      }
      if (lines.length === 0) {
        continue;
      }
      const mesh = CreateLineSystem(`wire-${key}`, { lines }, this.#scene);
      // In the item's own frame, so it stands and turns with it.
      mesh.parent = surface;
      mesh.color = Color3.FromHexString(HIDDEN_COLOR);
      mesh.alpha = HIDDEN_ALPHA;
      mesh.isPickable = false;
      mesh.renderingGroupId = OVERLAY_GROUP;
      this.#wires.set(key, { mesh, signature });
    }
  }

  #createAxes(): LinesMesh {
    const axes = groundAxes(GRID_EXTENT);
    const mesh = CreateLineSystem(
      'axes',
      {
        lines: axes.map(({ from, to }) => [Vector3.FromArray(from), Vector3.FromArray(to)]),
        colors: axes.map(({ color }) => [Color4.FromHexString(`${color}ff`), Color4.FromHexString(`${color}ff`)]),
      },
      this.#scene,
    );
    // A guide, as the grid is.
    mesh.isPickable = false;
    return mesh;
  }

  /**
   * Neu's ground: a plane in the ground tone lit by one light straight down, so it matches the background exactly where
   * nothing shades it, and darkens softly under each item. The items' own lights are a soft sky and a weak key from the
   * upper left, which model the bodies without a hard edge.
   */
  #createNeuGround(palette: NeuPalette, mode: ThemeMode): { mesh: Mesh; shadows: ShadowGenerator } {
    const ground = Color3.FromHexString(palette.ground);
    const sky = new HemisphericLight('ambient', new Vector3(0, 1, 0), this.#scene);
    sky.intensity = NEU_LIGHTS[mode].sky;
    sky.groundColor = ground.scale(0.75);
    const key = new DirectionalLight('key', new Vector3(1, -2, -1), this.#scene);
    key.intensity = NEU_LIGHTS[mode].key;
    key.specular = Color3.Black();

    const mesh = CreateGround('ground', { width: NEU_GROUND_EXTENT * 2, height: NEU_GROUND_EXTENT * 2 }, this.#scene);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    const material = new StandardMaterial('ground', this.#scene);
    material.diffuseColor = ground;
    material.specularColor = Color3.Black();
    // Drawn first (its material is the scene's first) and leaving no depth, so a body reaching below it still shows.
    material.disableDepthWrite = true;
    mesh.material = material;
    sky.excludedMeshes.push(mesh);
    key.excludedMeshes.push(mesh);

    const contact = new DirectionalLight('contact', new Vector3(0, -1, 0), this.#scene);
    contact.position = new Vector3(0, 100, 0);
    contact.intensity = 1;
    contact.specular = Color3.Black();
    contact.includedOnlyMeshes.push(mesh);
    // Blurred a little past the footprint: a soft pool at each body's foot, not a halo trailing away from it.
    const shadows = new ShadowGenerator(1024, contact);
    shadows.useBlurExponentialShadowMap = true;
    shadows.useKernelBlur = true;
    shadows.blurKernel = 32;
    shadows.setDarkness(NEU_SHADOW_DARKNESS[mode]);
    return { mesh, shadows };
  }

  #createBackdrop(): void {
    const backdrop = CreateIcoSphere('backdrop', { radius: BACKDROP_RADIUS, subdivisions: 6 }, this.#scene);
    const material = createLatticeMaterial(this.#scene, 'backdrop');
    setLattice(material, Color3.FromHexString('#3b4a7a'), 0.35);
    backdrop.material = material;
    backdrop.isPickable = false;
  }

  #createInstanceMesh(primitive: Instance3D['primitive']): Mesh {
    const mesh =
      primitive === 'sphere'
        ? CreateSphere(`effect-${primitive}`, { diameter: 1, segments: 12 }, this.#scene)
        : CreateBox(`effect-${primitive}`, { size: 1 }, this.#scene);
    const material = new StandardMaterial(`effect-${primitive}`, this.#scene);
    // White, so each instance's colour shows as given; a little self-light so packets read against the dark.
    material.diffuseColor = Color3.White();
    material.emissiveColor = new Color3(0.45, 0.45, 0.45);
    material.specularColor = Color3.Black();
    mesh.material = material;
    mesh.hasVertexAlpha = true;
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return mesh;
  }

  /** A unit-sized surface for the item's kind (scale then sizes it), or its supplied triangles. */
  #createSurface(item: RenderItem, data: MeshData | undefined): Mesh {
    const name = `item-${item.key}`;
    if (data) {
      const mesh = new Mesh(name, this.#scene);
      setTriangles(mesh, data);
      return mesh;
    }
    switch (item.type) {
      case 'sphere':
        return CreateSphere(name, { diameter: 1, segments: 48 }, this.#scene);
      case 'cylinder':
        return CreateCylinder(name, { diameter: 1, height: 1 }, this.#scene);
      case 'cone':
        return CreateCylinder(name, { diameterTop: 0, diameterBottom: 1, height: 1 }, this.#scene);
      case 'pyramid':
        return CreateCylinder(name, { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: 4 }, this.#scene);
      default:
        return CreateBox(name, { size: 1 }, this.#scene);
    }
  }

  #createItem(item: RenderItem, spec: MaterialSpec, data: MeshData | undefined, signature: string): ItemMeshes {
    const surface = this.#createSurface(item, data);
    const material = createSurfaceMaterial(this.#scene, `surface-${item.key}`, spec.kind === 'rim' ? 'pbr' : spec.kind);
    surface.material = material;
    // A sphere has no edge, and its pole fans would draw as stray dots; Neu's rim carries its hue instead.
    if (spec.edges && !(spec.kind === 'neu' && item.type === 'sphere')) {
      surface.enableEdgesRendering();
      surface.edgesWidth = 2;
    }
    const meshes: ItemMeshes = { signature, surface, material, ...(data ? { data } : {}) };
    // A see-through shell in the presentation theme carries a rim and a lattice, parented so they move with it.
    if (spec.kind === 'rim') {
      const rim = surface.clone(`rim-${item.key}`, surface);
      rim.position = Vector3.Zero();
      rim.scaling = Vector3.One();
      rim.disableEdgesRendering();
      rim.metadata = undefined;
      rim.isPickable = false;
      const rimMaterial = createRimMaterial(this.#scene, `rim-${item.key}`);
      rim.material = rimMaterial;
      const lattice = CreateIcoSphere(`lattice-${item.key}`, { radius: 0.5, subdivisions: 3 }, this.#scene);
      lattice.parent = surface;
      lattice.isPickable = false;
      const latticeMaterial = createLatticeMaterial(this.#scene, `lattice-${item.key}`);
      lattice.material = latticeMaterial;
      meshes.rim = { mesh: rim, material: rimMaterial };
      meshes.lattice = { mesh: lattice, material: latticeMaterial };
    }
    return meshes;
  }

  /**
   * Sets the Neu ground at the grid's plane, or just under the lowest solid body when one reaches below it, so each
   * contact shadow lies at its body's foot. A see-through shell or a composite's frame casts no shadow and is left out:
   * a large one would drop the ground far below the bodies inside it and part their shadows from them.
   */
  #placeGround(): void {
    if (!this.#ground) {
      return;
    }
    let lowest = Infinity;
    for (const surface of this.#ground.shadows.getShadowMap()?.renderList ?? []) {
      if (surface.isEnabled()) {
        surface.computeWorldMatrix(true);
        lowest = Math.min(lowest, surface.getBoundingInfo().boundingBox.minimumWorld.y);
      }
    }
    // A hair below, so a face resting on the ground does not fight it.
    this.#ground.mesh.position.y = Math.min(lowest, 0) - 0.002;
  }

  #updateItems(items: readonly RenderItem[], geometry: GeometrySource | undefined): void {
    const present = new Set(items.map((item) => item.key));
    for (const [key, meshes] of this.#items) {
      if (!present.has(key)) {
        meshes.surface.dispose(false, true);
        this.#items.delete(key);
        this.#inferencePoints.delete(key);
      }
    }
    for (const item of items) {
      const spec = materialSpec(item.style, this.#theme);
      if (item.type === 'edge' || item.type === 'face') {
        this.#updateSketch(item, spec);
        continue;
      }
      // An imported mesh carries its own triangles; Manifold supplies solids' and rounded cubes'.
      const data = geometry?.(item) ?? meshData(item);
      const signature = itemSignature(item.type, spec, data);
      let meshes = this.#items.get(item.key);
      if (
        meshes?.data &&
        data &&
        meshes.signature !== signature &&
        builtFor(meshes.signature) === builtFor(signature)
      ) {
        // A mesh made anew is not outlined until its outline's effect is ready, so a selected solid rebuilt on every
        // move of a drag flickers: other triangles go into the mesh that is there.
        setTriangles(meshes.surface, data);
        if (meshes.surface.edgesRenderer) {
          meshes.surface.disableEdgesRendering();
          meshes.surface.enableEdgesRendering();
        }
        meshes.signature = signature;
        meshes.data = data;
      } else if (meshes?.signature !== signature) {
        meshes?.surface.dispose(false, true);
        meshes = this.#createItem(item, spec, data, signature);
        this.#items.set(item.key, meshes);
      }
      const { surface, material, rim, lattice } = meshes;
      // Picking finds an item by the key its surface carries; a composite's frame says so, to be looked through, and an
      // item can become one or stop being one while it keeps its meshes.
      surface.metadata = { key: item.key, frame: item.frame === true };
      const visible = spec.alpha > 0.001;
      surface.setEnabled(visible);
      if (this.#ground) {
        if (castsNeuShadow(spec, item)) {
          this.#ground.shadows.addShadowCaster(surface);
        } else {
          this.#ground.shadows.removeShadowCaster(surface);
        }
      }
      if (!visible) {
        continue;
      }
      surface.position.set(item.center.x, item.center.y, item.center.z);
      surface.scaling.set(item.scale.x, item.scale.y, item.scale.z);
      surface.rotationQuaternion = Quaternion.FromEulerAngles(
        radians(item.rotation.x),
        radians(item.rotation.y),
        radians(item.rotation.z),
      );
      const color = Color3.FromHexString(spec.color);
      // Darker than the surface, so the edges read against it; Neu's body is the ground, so its edges are the hue itself.
      const edge = color.scale(spec.kind === 'neu' ? 1 : 0.45);
      surface.edgesColor = new Color4(edge.r, edge.g, edge.b, 1);
      // A rim shell's surface is nearly clear; the rim and lattice carry its colour. A Neu body is the ground's tone.
      const body = this.#palette && spec.kind === 'neu' ? Color3.FromHexString(this.#palette.ground) : color;
      setSurface(material, body, spec.kind === 'rim' ? spec.alpha * 0.25 : spec.alpha);
      // An item with a face erased shows its inside through the opening.
      setOpen(material, meshes.data?.drawn !== undefined);
      if (spec.kind === 'neu') {
        // A solid sphere's rim carries its hue; any other body's edges do, a rim on its flat faces would wash them, and
        // one round a see-through shell tints everything seen through it.
        setNeuAccent(material, item.type === 'sphere' && castsNeuShadow(spec, item) ? color : Color3.Black());
      }
      rim && setRim(rim.material, color, RIM_STRENGTH * Math.min(1, spec.alpha / 0.4));
      lattice && setLattice(lattice.material, color, LATTICE_OPACITY * Math.min(1, spec.alpha / 0.4));
    }
  }

  /**
   * Draws a sketch's edge or face, which is no body: it takes no lighting, casts no shadow, and is marked as selected
   * in its own colour rather than by a silhouette and a box. An edge's surface holds only its place and extent, for
   * the gizmo and the marquee, and its line is a child, so the line follows a drag before the document has the move.
   */
  #updateSketch(item: RenderItem, spec: MaterialSpec): void {
    const data = sketchData(item);
    let meshes = this.#items.get(item.key);
    const signature = data && itemSignature(item.type, spec, data);
    if (!data || meshes?.signature !== signature) {
      meshes?.surface.dispose(false, true);
      this.#items.delete(item.key);
      this.#inferencePoints.delete(item.key);
      if (!data || signature === undefined) {
        return;
      }
      const surface = new Mesh(`item-${item.key}`, this.#scene);
      const vertices = new VertexData();
      vertices.positions = data.positions;
      vertices.indices = data.indices;
      vertices.applyToMesh(surface);
      const material = new StandardMaterial(`sketch-${item.key}`, this.#scene);
      material.disableLighting = true;
      material.alpha = SKETCH_ALPHA;
      surface.material = material;
      if (item.type === 'edge') {
        // Its own triangles are one with no area, there for its extent alone.
        surface.isVisible = false;
        const tone = Color3.FromHexString(SKETCH_TONES.light.line);
        const line = CreateGreasedLine(
          `edge-${item.key}`,
          { points: [...data.positions.subarray(0, 6)] },
          {
            materialType: GreasedLineMeshMaterialType.MATERIAL_TYPE_SIMPLE,
            sizeAttenuation: true,
            width: EDGE_PX,
            color: tone,
            // A table of colours of its own, which it does not draw from: without one a line takes a texture every
            // line shares, and freeing one line's material frees it from under all the others.
            colors: [tone, tone],
            useColors: false,
          },
          this.#scene,
        );
        line.parent = surface;
        line.isPickable = false;
        meshes = { signature, surface, material, data, sketch: { line, alpha: 1 } };
      } else {
        // The back is the same triangles the other way round, so each side is drawn once, in its own tone.
        const back = new Mesh(`back-${item.key}`, this.#scene);
        const turned = new VertexData();
        turned.positions = data.positions;
        turned.indices = Uint32Array.from(
          data.indices,
          (_, index) => data.indices[index - (index % 3) + [0, 2, 1][index % 3]],
        );
        turned.applyToMesh(back);
        const backMaterial = new StandardMaterial(`sketch-back-${item.key}`, this.#scene);
        backMaterial.disableLighting = true;
        backMaterial.alpha = SKETCH_ALPHA;
        back.material = backMaterial;
        back.parent = surface;
        meshes = { signature, surface, material, data, sketch: { back, backMaterial } };
      }
      this.#items.set(item.key, meshes);
    }
    if (!meshes) {
      return;
    }
    const { surface, material, sketch } = meshes;
    // Below the cutoff a body is not drawn or picked, and nor is a sketch; above it a face keeps its two tones, as clear
    // as the item is, and a line fades toward the background.
    const visible = spec.alpha > 0.001;
    surface.setEnabled(visible);
    if (sketch && 'line' in sketch) {
      sketch.alpha = Math.min(1, spec.alpha);
    }
    if (sketch && 'back' in sketch) {
      material.alpha = SKETCH_ALPHA * Math.min(1, spec.alpha);
      sketch.backMaterial.alpha = SKETCH_ALPHA * Math.min(1, spec.alpha);
    }
    // An edge is found by how near the pointer is to its line, which has no area; a face by either of its sides.
    const tag = item.type === 'face' ? { key: item.key, frame: false } : undefined;
    surface.metadata = tag;
    if (sketch && 'back' in sketch) {
      sketch.back.metadata = tag;
    }
    surface.position.set(item.center.x, item.center.y, item.center.z);
    surface.scaling.set(item.scale.x, item.scale.y, item.scale.z);
    surface.rotationQuaternion = Quaternion.FromEulerAngles(
      radians(item.rotation.x),
      radians(item.rotation.y),
      radians(item.rotation.z),
    );
    this.#paintSketch(item.key, meshes);
  }

  /** Colours a sketch's edge or face as it is: in its own tones, or in the selection's when it is selected. */
  #paintSketch(key: string, { material, sketch }: ItemMeshes): void {
    if (!sketch) {
      return;
    }
    const tones = SKETCH_TONES[isDark(this.#background) ? 'dark' : 'light'];
    const selected = this.#selected.has(key) || this.#inSelectedGroup(key);
    const selection = Color3.FromHexString(this.#selection);
    if ('line' in sketch) {
      const line: Material | null = sketch.line.material;
      // The line is drawn half as many of the drawing buffer's pixels wide as its width says, and the hardware scaling
      // makes those more or fewer than CSS's.
      const width = (2 * (selected ? EDGE_SELECTED_PX : EDGE_PX)) / this.#engine.getHardwareScalingLevel();
      if (line instanceof GreasedLineSimpleMaterial) {
        const tone = selected ? selection : Color3.FromHexString(tones.line);
        line.color = Color3.Lerp(Color3.FromHexString(this.#background), tone, sketch.alpha);
        line.width = width;
      }
      return;
    }
    const tinted = (tone: string) => {
      const base = Color3.FromHexString(tone);
      return selected ? Color3.Lerp(base, selection, FACE_TINT) : base;
    };
    if (material instanceof StandardMaterial) {
      material.emissiveColor = tinted(tones.front);
    }
    sketch.backMaterial.emissiveColor = tinted(tones.back);
  }

  /**
   * Draws each score as a line on its item's face, a child of the item's surface in the surface's own coordinates, so
   * it follows a gizmo drag before the document has the move.
   */
  #updateScores(list: RenderList): void {
    const present = new Set<string>();
    for (const score of list.scores ?? []) {
      const surface = this.#items.get(score.target)?.surface;
      if (!surface || !surface.isEnabled() || score.points.length < 2) {
        continue;
      }
      present.add(score.key);
      const signature = JSON.stringify([score.face, score.points]);
      const existing = this.#scores.get(score.key);
      const edge = surface.edgesColor;
      if (existing && existing.surface === surface && !existing.line.isDisposed() && existing.signature === signature) {
        existing.line.color = new Color3(edge.r, edge.g, edge.b);
        continue;
      }
      existing?.line.dispose();
      surface.computeWorldMatrix(true);
      // The lift is a world length, and the line is in the surface's units, which its scale stretches.
      const out = new Vector3(score.face.x, score.face.y, score.face.z).normalize();
      const stretch = Vector3.TransformNormal(out, surface.getWorldMatrix()).length() || 1;
      // Half a pane's lift, so a pane or an outline over the face covers the score rather than stripes with it.
      const lift = out.scale(FACE_LIFT / 2 / stretch);
      const line = CreateLines(
        `score-${score.key}`,
        { points: score.points.map(({ x, y, z }) => new Vector3(x, y, z).addInPlace(lift)) },
        this.#scene,
      );
      line.parent = surface;
      // As dark as the item's own edges, so a score reads as an edge of it.
      line.color = new Color3(edge.r, edge.g, edge.b);
      line.isPickable = false;
      this.#scores.set(score.key, { line, surface, signature });
    }
    for (const [key, { line }] of this.#scores) {
      if (!present.has(key)) {
        line.dispose();
        this.#scores.delete(key);
      }
    }
  }

  #updateLinks(list: RenderList): void {
    const present = new Set<string>();
    for (const link of list.links) {
      present.add(link.key);
      const points = [new Vector3(link.from.x, link.from.y, link.from.z), new Vector3(link.to.x, link.to.y, link.to.z)];
      const existing = this.#links.get(link.key);
      const line = CreateLines(`link-${link.key}`, { points, updatable: true, instance: existing }, this.#scene);
      if (!existing) {
        // A Neu link is a darker line of the ground, as a 2D Neu link is a groove in it.
        line.color = this.#palette
          ? Color3.FromHexString(this.#palette.ground).scale(0.6)
          : Color3.FromHexString(this.#theme === 'presentation' ? '#8ea2e6' : '#555b66');
        line.isPickable = false;
        this.#links.set(link.key, line);
      }
      line.alpha = link.style?.opacity ?? 0.6;
    }
    for (const [key, line] of this.#links) {
      if (!present.has(key)) {
        line.dispose();
        this.#links.delete(key);
      }
    }
  }

  #updateInstances(items: readonly Instance3D[]): void {
    for (const primitive of ['sphere', 'cube'] as const) {
      const mesh = this.#instances[primitive];
      const chosen = items.filter((item) => item.primitive === primitive && item.opacity > 0);
      mesh.setEnabled(chosen.length > 0);
      if (chosen.length === 0) {
        continue;
      }
      const matrices = new Float32Array(chosen.length * 16);
      const colors = new Float32Array(chosen.length * 4);
      chosen.forEach((item, index) => {
        // Unit primitives are a unit across; an item's scale is its radius or half-width.
        const size = item.scale * 2;
        Matrix.Compose(
          new Vector3(size, size, size),
          Quaternion.Identity(),
          new Vector3(item.position.x, item.position.y, item.position.z),
        ).copyToArray(matrices, index * 16);
        const color = Color3.FromHexString(item.color);
        colors.set([color.r, color.g, color.b, item.opacity], index * 4);
      });
      mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
      mesh.thinInstanceSetBuffer('color', colors, 4, false);
    }
  }
}
