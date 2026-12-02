//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type * as Util from '@dxos/react-ui/Util';
import {
  type Bounds,
  type LayoutIntent,
  type Scene,
  applyIntent,
  faceEdges,
  findLayout,
  findModel,
  findScene,
  placesCycle,
  reshapedId,
  resolveLayout3D,
} from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { Marquee } from '../../components/index.ts';
import { useCommandHeld } from '../../hooks/index.ts';
import { type Part, type PartSelection, isHandDrag, keyAction } from '../../model/index.ts';
import { DETENT_PX, type MarqueeMode, boundsFromPoints, marqueeMode, marqueeSelection } from '../../utils/index.ts';
import { axisPoint, planePoint, project } from '../camera.ts';
import { type Box, facePoints, flushWith } from '../faces.ts';
import { AXIS_COLORS } from '../grid.ts';
import { inferAlong } from '../infer.ts';
import { SceneLabels } from '../labels.tsx';
import { type MeshParts, meshParts } from '../parts.ts';
import { GROUND_PLANE, type WorkPlane, planeAxes, planeThrough } from '../plane.ts';
import { type Chord, ringCenter } from '../regions.ts';
import { type RenderItem, renderList } from '../render-list.ts';
import {
  type GeometrySource,
  type GizmoMode,
  type MeshData,
  type PickResult,
  type WorldTransform,
} from '../renderer.ts';
import { DEFAULT_CAMERA, onScene, useManifoldGeometry, useOrbit, useSceneRenderer } from '../Scene3DView/index.ts';
import { scoreElement, scoreOf } from '../score.ts';
import { facePlace, sketchOf } from '../sketch.ts';
import { SNAP } from '../snap.ts';
import { type Theme3D, toTheme3D } from '../style.ts';
import { type Aim, aimPoint, scoresFace } from './aim.ts';
import { type Chain, chainClick, chainNamer, chainNow, drawnIntent, lineNear } from './chain.ts';
import {
  type GroundBase,
  createdElement,
  dragBase,
  dragHeight,
  placedElement,
  placedOnBase,
  sizesInOneStep,
} from './create.ts';
import { deleteAction, eraseIntent, freeIds } from './erase.ts';
import { cutsRegion, faceAxis, faceDepth, faceNormal, lineStop, offeredFaces, pickFace, regionFor } from './face.ts';
import { type FrameTransform, frameTransform, scaleToLocal, toLayout, toLocal, toWorld } from './frame.ts';
import { axisOf, extrudeIntent, gizmoIntent, screenLength } from './gizmo.ts';
import { marqueeHits } from './marquee.ts';
import { nearestOnScreen, planeMove } from './move.ts';
import {
  type ElementFace,
  type OfferedFace,
  type OfferedPart,
  facePart,
  handleUp,
  keptParts,
  middleOf,
  offeredParts,
  openedTo,
  partAt,
  partCorners,
  partKey,
  placedParts,
  samePart,
  sameParts,
  selectedFace,
  sweptParts,
  toggleParts,
} from './parts.ts';
import { reshapedParts, reshapeIntent, reshapeProblem } from './reshape.ts';
import { targetOf } from './target.ts';
import {
  type Tool3D,
  clickCreates,
  clickSelects,
  doubleClickTarget,
  dragSelects,
  editableTool,
  extrudesFace,
  groundSnap,
  menuSelection,
  orbitButtons,
  restingCenter,
  sameFace,
} from './tools.ts';

/**
 * What a left click does: select, transform the selection with a gizmo, link two elements, place one, (line) draw a
 * line across a face, or (extrude) drag a face along its normal.
 */

export type Interaction3DProps = Util.ThemedClassName<{
  document: Scene.SceneDocument;
  /** The scene the editor looks through. */
  scene: string;
  /** The layout being edited: the scene's own, or a composite's parts when drilled in. */
  editing?: string;
  /** Ids of elements in the edited layout. */
  selection: readonly string[];
  tool: Tool3D;
  /** Locked: only select and orbit work, and nothing is changed by a click, drag or key. */
  readonly?: boolean;
  theme?: Theme3D;
  /** Draws the ground grid. */
  grid?: boolean;
  /** Draws the x, y and z axes, in red, green and blue. */
  axes?: boolean;
  /** A debugging aid: draws the hidden geometry, every edge of every triangle, over the bodies. */
  debug?: boolean;
  /** Gizmos and placing snap to the grid; holding Alt frees one gesture. */
  snap?: boolean;
  /**
   * The work plane: the grid is drawn on it, a shape is made on it, and a body dragged with Move slides parallel to it.
   * The ground (y = 0) when unset.
   */
  plane?: WorkPlane;
  /** Overlays drawn over the scene (floating panels); their pointer events never reach the scene. */
  children?: ReactNode;
  /** Called with the view's size as it is laid out and resized, e.g. to fit the camera to it. */
  onResize?: (size: { width: number; height: number }) => void;
  /** Where to look; the scene's camera when unset. */
  camera?: Scene.Camera3D;
  geometry?: GeometrySource;
  onSelect: (ids: string[]) => void;
  onIntent: (layout: string, intent: LayoutIntent) => void;
  /** Drills into a composite's parts layout, or back out to the scene's layout. */
  onEdit: (layout: string) => void;
  /** The orbit camera, each time it moves. */
  onCameraChange?: (camera: Scene.Camera3D) => void;
  /**
   * The element opened to its parts by a double-click, and the faces, edges and points of it that are selected; Extrude
   * acts on the face when one face alone is.
   */
  parts?: PartSelection;
  onPartsChange?: (parts: PartSelection | undefined) => void;
  /** A right-click, where it was and on what; an unselected element is selected first. */
  onContextMenu?: (at: { x: number; y: number }, kind: 'element' | 'canvas') => void;
}>;

/** A swept base's height before the pointer raises it, when snapping is off. */
const FLAT = 0.1;

/** What a drag sizes: a new shape of a kind, or a placement of a model object (by its definition's proportions). */
type Shape =
  | { kind: 'create'; type: string }
  | { kind: 'place'; object: string; definition: Scene.Object3D | undefined };

/** How far a press may travel and still be a click rather than a drag. */
const CLICK_SLOP = 4;

/** Everything outside the edited composite fades to this, so the parts read as the thing being edited. */
const DIMMED = 0.2;

/** The opacity at or below which the renderer disables an item, as it does a cleared drawn edge. */
const HIDDEN_OPACITY = 0.001;

/** How near an edge the pointer must be, in pixels, for a line's point to be held on it. */
const EDGE_REACH_PX = 6;

/** The first id of the form `base-n` the layout does not use. */
const freeId = (layout: Scene.LayoutRecord | undefined, base: string): string => {
  let index = 1;
  while (layout?.elements[`${base}-${index}`]) {
    index++;
  }
  return `${base}-${index}`;
};

/** The object `id` of the layout's 3D model, which a placement is sized and rested by. */
const modelObject = (
  doc: Scene.SceneDocument,
  layout: Scene.LayoutRecord | undefined,
  id: string,
): Scene.Object3D | undefined => {
  const model = layout?.model === undefined ? undefined : findModel(doc, layout.model);
  return model?.dim === '3d' ? model.objects[id] : undefined;
};

const isGizmoMode = (tool: Tool3D): tool is GizmoMode => tool === 'move' || tool === 'rotate' || tool === 'scale';

/**
 * The 3D interaction layer `Viewport3D` mounts, as `Canvas.Root` and its pointer machine are 2D's (`Interaction2D`).
 * It arranges a 3D layout: click selects (shift toggles, empty space clears), a drag over empty space with Select sweeps a
 * marquee that selects the bodies under it (shift toggles them, alt takes them away), a gizmo moves, rotates or scales the one
 * selected element, the link tool binds two clicked elements, and a create or place tool puts an element where the
 * pointer meets the ground. The line tool draws a line across a face between two points of its boundary, which splits
 * the face in two; the extrude tool pulls or pushes the face under the pointer, which is the flat patch of the element's
 * surface there: a whole side, a part a line cut off, or a face a cut left. A double-click on a composite edits its
 * parts, with the rest of the scene faded; one on a plain element opens it, and then Select picks its faces, edges and
 * points: a click the one under it, a drag those wholly inside the box. Move then stands its gizmo on the selected parts
 * and moves their corners, which reshapes the element, and Delete erases its selected faces, which leaves it drawn
 * open there. Escape backs out of the innermost of a drag, an opened element, the selection and the composite; Delete
 * with no element opened removes the selection. The middle button orbits (Shift pans) while a tool owns the left; the
 * right button opens the menu.
 */
export const Interaction3D = ({
  classNames,
  document: doc,
  scene: sceneId,
  editing: editingProp,
  selection,
  tool: toolProp,
  readonly = false,
  theme,
  grid = false,
  axes = false,
  debug = false,
  snap = false,
  plane = GROUND_PLANE,
  children,
  onResize,
  camera,
  geometry: givenGeometry,
  onSelect,
  onIntent: onIntentProp,
  onEdit,
  onCameraChange,
  onContextMenu,
  parts,
  onPartsChange,
}: Interaction3DProps) => {
  // The one selected face, which Extrude drags wherever its drag starts.
  const face = useMemo(() => selectedFace(parts), [parts]);
  const tool = editableTool(toolProp, readonly);
  // Locked, every edit stops here, whichever gesture or key would have made it.
  const onIntent = useCallback(
    (layout: string, intent: LayoutIntent) => !readonly && onIntentProp(layout, intent),
    [readonly, onIntentProp],
  );
  const scene = findScene(doc, sceneId);
  const editing = editingProp ?? scene?.layout ?? '';
  const layout = findLayout(doc, editing);
  const look: Theme3D = theme ?? toTheme3D(scene?.theme) ?? 'cad';
  const given = camera ?? (scene?.dim === '3d' ? scene.camera : DEFAULT_CAMERA);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { renderer, size, mode } = useSceneRenderer(containerRef, canvasRef, look);
  useEffect(() => onResize?.(size), [size, onResize]);
  const view = useOrbit(containerRef, given, size, {
    enabled: true,
    buttons: orbitButtons(tool),
    onChange: onCameraChange,
  });

  // The edited layout's drawn items, by the frame that shows them (`''` at the top level) and then by element id. A
  // composite placed several times is edited through the frame last clicked, or else the first.
  // A shape being sized by a drag, drawn as it will land but not yet in the layout.
  const [draft, setDraft] = useState<Scene.Element3D>();
  // The extrusion a face drag would make, drawn as the pointer moves but not yet in the layout.
  const [extrusion, setExtrusion] = useState<LayoutIntent>();
  // A body being dragged on the work plane, drawn where it goes until the document it was committed to moves on.
  const [moved, setMoved] = useState<{ intent: LayoutIntent; doc: Scene.SceneDocument }>();
  // Dropped once the document moves on, or an undo back to the document it was drawn over would draw it again.
  useEffect(() => setMoved(undefined), [doc]);
  // Loaded once Extrude is picked or an element is opened, so the first drag draws its solid rather than a stand-in,
  // and a move of parts, which is written only once its solid is known to build, is not held up.
  const geometry = useManifoldGeometry(doc, givenGeometry, { preload: tool === 'extrude' || parts !== undefined });
  // A released preview is held until the document has what it committed, which a stored document takes a moment to.
  const previewId = draft?.id ?? (extrusion?.kind === 'extrude' ? extrusion.id : undefined);
  const landed = previewId !== undefined && layout?.elements[previewId] !== undefined;
  useEffect(() => {
    if (landed) {
      setDraft(undefined);
      setExtrusion(undefined);
    }
  }, [landed]);
  const drawnDoc = useMemo(() => {
    // Until the solid can be built, the face keeps its place rather than a stand-in's.
    const preview: LayoutIntent | undefined =
      moved?.doc === doc && (moved.intent.kind !== 'reshape' || geometry)
        ? moved.intent
        : landed
          ? undefined
          : draft
            ? { kind: 'create', element: draft }
            : geometry && extrusion;
    return preview === undefined
      ? doc
      : {
          ...doc,
          layouts: doc.layouts.map((record) =>
            record.id === (editingProp ?? scene?.layout) && record.dim === '3d' ? applyIntent(record, preview) : record,
          ),
        };
  }, [doc, draft, extrusion, moved, geometry, landed, editingProp, scene]);
  const list = useMemo(() => renderList(drawnDoc, scene), [drawnDoc, scene]);
  const frames = useMemo(() => {
    const byFrame = new Map<string, Map<string, RenderItem>>();
    // Resolved in the drawn document, so a shape being dragged out has an item to box.
    for (const item of list.items) {
      const target = targetOf(drawnDoc, sceneId, item.key);
      if (target?.layout !== editing) {
        continue;
      }
      const frame = item.key.split('/').slice(0, -1).join('/');
      const items = byFrame.get(frame) ?? new Map<string, RenderItem>();
      items.has(target.element) || items.set(target.element, item);
      byFrame.set(frame, items);
    }
    return byFrame;
  }, [drawnDoc, sceneId, list, editing]);
  const [frameHint, setFrameHint] = useState<string>();
  const commandHeld = useCommandHeld();
  const drilled = editing !== scene?.layout;
  const prefix = frameHint !== undefined && frames.has(frameHint) ? frameHint : (frames.keys().next().value ?? '');
  const keys = useMemo(() => frames.get(prefix) ?? new Map<string, RenderItem>(), [frames, prefix]);
  // Parts no element places are not drawn, so there is nothing to edit them through.
  const unplaced = drilled && frames.size === 0;
  const resolved = useMemo(() => (layout?.dim === '3d' ? resolveLayout3D(doc, layout) : {}), [doc, layout]);
  // What is drawn in the edited layout, SketchUp's way: its edges where they stand, in the layout's coordinates, and
  // its faces by the edges they name. The Line tool draws among them, and a click near an edge picks it.
  const sketch = useMemo(() => sketchOf(resolved), [resolved]);
  /** Whether an element is an edge or a face of the sketch: drawn flat, with no sides to open, score or extrude. */
  const isSketched = useCallback(
    (id: string | undefined) => id !== undefined && (resolved[id]?.kind === 'edge' || resolved[id]?.kind === 'face'),
    [resolved],
  );
  const transform = useMemo(
    () => frameTransform([...keys].flatMap(([id, item]) => (resolved[id] ? [[item, resolved[id]] as const] : []))),
    [keys, resolved],
  );

  const shown = useMemo(() => {
    if (!drilled || unplaced) {
      return list;
    }
    const inside = (key: string) => key.startsWith(`${prefix}/`);
    return {
      ...list,
      items: list.items.map((item) =>
        inside(item.key) ? item : { ...item, style: { ...item.style, opacity: (item.style?.opacity ?? 1) * DIMMED } },
      ),
    };
  }, [list, drilled, unplaced, prefix]);

  useLayoutEffect(() => {
    if (renderer && size.width > 0) {
      renderer.render(shown, view, { geometry });
    }
  }, [renderer, shown, view, geometry, size]);
  // Each item's triangles in the world, read once for a drawn list: what the face under the pointer is read from.
  const meshes = useMemo(() => new Map<string, MeshData | undefined>(), [renderer, shown, geometry, size]);
  const meshOf = useCallback(
    (key: string) => {
      meshes.has(key) || meshes.set(key, renderer?.worldMesh(key));
      return meshes.get(key);
    },
    [meshes, renderer],
  );
  /** The lines scored across `element`'s faces, in the world. */
  const chordsOf = useCallback(
    (element: string, key: string): Chord[] =>
      Object.values(layout?.dim === '3d' ? layout.elements : {}).flatMap((other) => {
        const score = scoreOf(other);
        const points =
          score?.target === element ? score.points.flatMap((point) => renderer?.toWorld(key, point) ?? []) : [];
        return points.slice(1).map((to, index) => ({ from: points[index], to }));
      }),
    [layout, renderer],
  );
  // An item's flat faces, edges and points in the world, read once for a drawn list, as its triangles are.
  const shapes = useMemo(() => new Map<string, { shape: MeshParts; faces: OfferedFace[] } | undefined>(), [meshes]);
  /** The flat faces, edges and points of `element`, drawn as item `key`, with its faces as a pick names them. */
  const shapeOf = useCallback(
    (element: string, key: string) => {
      if (!shapes.has(key)) {
        const mesh = meshOf(key);
        const shape = mesh && meshParts(mesh);
        shapes.set(key, mesh && shape && { shape, faces: offeredFaces(mesh, shape, chordsOf(element, key)) });
      }
      return shapes.get(key);
    },
    [shapes, meshOf, chordsOf],
  );
  /**
   * The face of `element` a pick is on: the flat patch of its surface there, with its outline and the regions the
   * lines across it split it into, in the world. Where the surface is not flat it is that side of the element's bounds.
   */
  const faceAt = useCallback(
    (element: string, hit: PickResult | undefined) => {
      const key = keys.get(element)?.key;
      // An edge is a line and a face a sheet: neither is a side of a solid.
      if (key === undefined || !hit?.normal || !hit.point || isSketched(element)) {
        return undefined;
      }
      const normal = faceNormal(hit.normal);
      const mesh = meshOf(key);
      // Among the element's flat faces: a facet of a sphere is flat by itself, and is no face.
      const picked =
        mesh && pickFace(mesh, normal, hit.point, chordsOf(element, key), shapeOf(element, key)?.shape.faces);
      if (!picked) {
        return { key, face: { element, normal: axisOf(hit.normal) }, regions: [] };
      }
      // A face that is not a whole side is named by its outline, in the element's own coordinates so it moves with it.
      const region = picked.plain ? undefined : picked.ring.flatMap((point) => renderer?.toOwn(key, point) ?? []);
      const face: ElementFace = { element, normal, ...(region ? { region } : {}) };
      return { key, face, ring: picked.ring, regions: picked.regions };
    },
    [keys, meshOf, chordsOf, shapeOf, renderer, isSketched],
  );
  /** A face's outline in the world, where it is not a whole side of its element's bounds. */
  const ringOf = useCallback(
    (face: ElementFace | undefined) => {
      const key = face === undefined ? undefined : keys.get(face.element)?.key;
      const ring =
        key === undefined ? [] : (face?.region ?? []).flatMap((point) => renderer?.toWorld(key, point) ?? []);
      return ring.length >= 3 ? ring : undefined;
    },
    [keys, renderer],
  );
  /** The middle of a face in the world: of its outline, or of that side of its element's bounds. */
  const centerOf = useCallback(
    (face: ElementFace) => {
      const key = keys.get(face.element)?.key;
      const ring = ringOf(face);
      return ring
        ? ringCenter(ring, face.normal)
        : key === undefined
          ? undefined
          : renderer?.faceCenter(key, face.normal);
    },
    [keys, ringOf, renderer],
  );

  useLayoutEffect(() => renderer?.setGrid(grid), [renderer, grid]);
  useLayoutEffect(() => renderer?.setAxes(axes), [renderer, axes]);
  useLayoutEffect(() => renderer?.setHiddenGeometry(debug), [renderer, debug]);
  useLayoutEffect(() => renderer?.setPlane(plane), [renderer, plane]);
  // Holding Alt frees the gesture under way from the grid.
  const [alt, setAlt] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => setAlt(event.altKey);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);
  useLayoutEffect(() => renderer?.setSnap(snap && !alt), [renderer, snap, alt]);
  // Holding X, Y or Z holds a body drag, and a line being drawn, to that world axis.
  const heldAxis = useRef<'x' | 'y' | 'z'>(undefined);
  const redrag = useRef<() => void>(undefined);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      // A chord (undo is the command key with Z) holds no axis, and its letter's release is never reported on macOS.
      if ((key !== 'x' && key !== 'y' && key !== 'z') || event.metaKey || event.ctrlKey) {
        return;
      }
      const next = event.type === 'keydown' ? key : heldAxis.current === key ? undefined : heldAxis.current;
      if (next !== heldAxis.current) {
        heldAxis.current = next;
        redrag.current?.();
      }
    };
    // A key let go while the window had lost focus never reports its release.
    const onBlur = () => {
      heldAxis.current = undefined;
      redrag.current?.();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // A shape being dragged out is boxed as the selection is, so its extent reads while it is sized.
  const drawnSelection = useMemo(() => {
    const boxed = draft && !selection.includes(draft.id) ? [...selection, draft.id] : selection;
    // Only what is selected is marked: an element with parts of it selected is not outlined, they are.
    return parts && parts.parts.length > 0 ? boxed.filter((id) => id !== parts.element) : boxed;
  }, [selection, draft, parts]);
  useLayoutEffect(() => {
    // A group draws no item of its own: its key is the one its members are drawn under, which the renderer boxes.
    renderer?.select(drawnSelection.map((id) => keys.get(id)?.key ?? (prefix ? `${prefix}/${id}` : id)));
  }, [renderer, drawnSelection, keys, prefix, shown]);

  const toScreen = useCallback((point: Scene.Vec3) => project(view, size, point), [view, size]);
  // The element opened to its parts, and the item it is drawn as.
  const opened = parts?.element;
  const openKey = opened === undefined ? undefined : keys.get(opened)?.key;
  /** The parts the opened element offers as the camera shows it: none while nothing is opened. */
  // The part of the opened element the pointer is over with Select: what a click there would pick, shown before it.
  const [hoveredPart, setHoveredPart] = useState<Part>();
  useEffect(() => setHoveredPart(undefined), [tool, editing, parts?.element]);
  const offer = useCallback((): OfferedPart[] => {
    if (opened === undefined || openKey === undefined) {
      return [];
    }
    const found = shapeOf(opened, openKey);
    return found ? offeredParts({ ...found, toScreen, toOwn: (point) => renderer?.toOwn(openKey, point) }) : [];
  }, [opened, openKey, shapeOf, toScreen, renderer]);

  useLayoutEffect(() => {
    if (!renderer) {
      return;
    }
    if (!parts || openKey === undefined) {
      renderer.selectParts(undefined);
      return;
    }
    const world = (point: Scene.Vec3) => renderer.toWorld(openKey, point);
    const offered = offer();
    // A whole side carries no outline, and is drawn by the one it is offered with: a side a cut shortened stops short
    // of the bounds.
    const outlines = new Map(
      offered.flatMap(({ part, corners }) => (part.part === 'face' ? [[partKey(part), corners] as const] : [])),
    );
    const [from, to] = hoveredPart?.part === 'edge' ? hoveredPart.ends.map(world) : [];
    const at = hoveredPart?.part === 'point' ? world(hoveredPart.at) : undefined;
    const hover = from && to ? { edge: [from, to] as const } : at ? { point: at } : undefined;
    renderer.selectParts(openKey, {
      faces: parts.parts.flatMap((part) => {
        if (part.part !== 'face') {
          return [];
        }
        const ring = ringOf({ element: parts.element, ...part }) ?? outlines.get(partKey(part));
        return [{ normal: part.normal, ...(ring ? { ring } : {}) }];
      }),
      edges: parts.parts.flatMap((part) => {
        const [from, to] = part.part === 'edge' ? part.ends.map(world) : [];
        const ends: readonly [Scene.Vec3, Scene.Vec3] | undefined = from && to ? [from, to] : undefined;
        return ends ? [ends] : [];
      }),
      points: parts.parts.flatMap((part) => (part.part === 'point' ? (world(part.at) ?? []) : [])),
      ...(hover ? { hover } : {}),
    });
  }, [renderer, parts, hoveredPart, openKey, ringOf, offer, shown]);

  // The gizmo sits on the first selected element and a drag carries the rest along; its end becomes one intent per
  // element, in the edited layout's coordinates.
  const lead = selection[0];
  const leadKey = lead === undefined ? undefined : keys.get(lead)?.key;
  // What the parts' handle moves: the opened element, and its selected parts and their corners in the world, with the
  // frame they are drawn in, as they stood when the handle was put on them; a drag's preview hides the element.
  const handled = useRef<{ target: string; parts: Part[]; corners: Scene.Vec3[]; transform: FrameTransform }>(
    undefined,
  );
  // The same while the handle is being dragged.
  const reshaping = useRef<typeof handled.current>(undefined);
  // The furthest move of the drag whose solid could be built, which is what a move past it draws and writes.
  const reached = useRef<{ intent: Extract<LayoutIntent, { kind: 'reshape' }>; delta: Scene.Vec3 }>(undefined);
  // Counts the drags that ended past what was written, after which the handle is stood back on the parts.
  const [overran, setOverran] = useState(0);
  /** Draws the move of the handled parts by `delta` (in the world), or writes it when `landing`. */
  const reshape = useRef<(delta: Scene.Vec3, landing: boolean) => void>(undefined);
  const reshapeTo = (delta: Scene.Vec3, landing: boolean) => {
    // A drag that outlives a switch to readonly would draw, select and open a move that is never written.
    if (readonly) {
      return;
    }
    const current = (reshaping.current ??= handled.current);
    if (!current) {
      return;
    }
    const { target, corners, transform: frame } = current;
    const asked = reshapeIntent({ id: freeId(layout, 'move'), target, corners, delta, transform: frame });
    if (!asked) {
      reached.current = undefined;
    } else if (layout && geometry && reshapeProblem(doc, layout, asked, geometry.problem) === undefined) {
      // Until the solids can be built nothing says the move is sound, so none is drawn or written.
      reached.current = { intent: asked, delta };
    }
    const held = reached.current;
    if (!landing) {
      setMoved(held ? { intent: held.intent, doc } : undefined);
      return;
    }
    reshaping.current = undefined;
    reached.current = undefined;
    // Checked again against the document as it is now, which a peer may have changed since the move was sampled.
    const sound =
      held && layout && geometry && layout.elements[held.intent.target] !== undefined
        ? reshapeProblem(doc, layout, held.intent, geometry.problem) === undefined
        : false;
    (sound && held?.delta === delta) || setOverran((count) => count + 1);
    if (!held || !sound) {
      setMoved(undefined);
      return;
    }
    // The moved solid stays drawn until the document has it, and stays open with the same parts where they now are.
    setMoved({ intent: held.intent, doc });
    onIntent(editing, held.intent);
    const id = layout ? reshapedId(layout, held.intent) : held.intent.id;
    onSelect([id]);
    onPartsChange?.({ element: id, parts: reshapedParts(current.parts, held.delta, frame) });
  };
  // Published once committed, ahead of the effect that hands it to the handle, since a render React discards must not
  // replace what a drag calls.
  useLayoutEffect(() => {
    reshape.current = reshapeTo;
  });
  // Ahead of the effect that puts the handle on the parts, so a drag cancelled here gives the handle up.
  useLayoutEffect(() => {
    if (readonly && reshaping.current) {
      reshaping.current = undefined;
      reached.current = undefined;
      setMoved(undefined);
    }
  }, [readonly]);
  useLayoutEffect(() => {
    if (!renderer) {
      return;
    }
    // A drag of the parts' handle keeps it: the preview it draws hides the element its corners were read from.
    if (reshaping.current) {
      return;
    }
    // Move, with parts of an opened element selected, moves their corners; with none it moves the element.
    const offered = tool === 'move' && parts && parts.parts.length > 0 && openKey !== undefined ? offer() : [];
    const corners = parts ? partCorners(offered, parts.parts) : [];
    const middle = middleOf(corners);
    if (parts && openKey !== undefined && middle) {
      handled.current = {
        target: parts.element,
        parts: placedParts(parts.parts, (point) => renderer.toWorld(openKey, point)),
        corners,
        transform,
      };
      renderer.attachHandle(
        middle,
        {
          move: (delta) => reshape.current?.(delta, false),
          end: (delta) => reshape.current?.(delta, true),
        },
        // One face alone is moved along its own normal: the handle's up arrow is square to it.
        handleUp(offered, parts.parts),
      );
      return;
    }
    handled.current = undefined;
    const members = selection.filter((id) => resolved[id] !== undefined && keys.get(id) !== undefined);
    const before = lead === undefined ? undefined : resolved[lead];
    const item = lead === undefined ? undefined : keys.get(lead);
    // A face is neither turned nor resized: it has no place of its own, and its edges would come apart.
    const refused = before?.kind === 'face' && tool !== 'move';
    // A face's edges go with it as it is dragged, as they do once the move is written.
    const carried = members.flatMap((id) => (resolved[id]?.kind === 'face' ? faceEdges(resolved[id]) : []));
    // One element whose aspect is locked keeps the whole group to even scaling.
    const uniform = members.some((id) => {
      const placed = layout?.elements[id]?.object;
      return placed !== undefined && modelObject(doc, layout, placed)?.lockAspect === true;
    });
    const intentOf = (id: string, after: WorldTransform) => {
      // A face stands at the middle of its edges, which is where its item was before the drag.
      const place = resolved[id]?.kind === 'face' ? facePlace(resolved, id)?.center : undefined;
      const from = resolved[id] && (place ? { ...resolved[id], center: place } : resolved[id]);
      return from && isGizmoMode(tool)
        ? gizmoIntent(tool, id, from, {
            center: toLocal(transform, after.center),
            rotation: after.rotation,
            scale: scaleToLocal(transform, after.scale),
          })
        : undefined;
    };
    renderer.attachGizmo(
      before && item && isGizmoMode(tool) && !refused ? leadKey : undefined,
      isGizmoMode(tool) ? tool : undefined,
      (after: WorldTransform, group: Record<string, WorldTransform>) => {
        if (lead === undefined) {
          return;
        }
        const intents = [
          intentOf(lead, after),
          ...members.flatMap((id) => {
            const key = keys.get(id)?.key;
            const moved = id === lead || key === undefined ? undefined : group[key];
            return moved ? [intentOf(id, moved)] : [];
          }),
        ].filter((intent) => intent !== undefined);
        const [first] = intents;
        if (first?.kind === 'move' && members.some(isSketched)) {
          // Every element was carried by the one move, so it is written as one: a face moves by its edges, and an edge
          // that is selected with its face is then moved once, not twice.
          onIntent(editing, { ...first, ids: members });
          return;
        }
        // One intent, so one undo puts every element back.
        intents.length > 0 && onIntent(editing, intents.length === 1 ? intents[0] : { kind: 'batch', intents });
      },
      {
        uniform,
        group: [...new Set([...members, ...carried])].flatMap((id) => (id === lead ? [] : (keys.get(id)?.key ?? []))),
      },
    );
  }, [
    overran,
    renderer,
    tool,
    lead,
    leadKey,
    selection,
    resolved,
    keys,
    transform,
    editing,
    onIntent,
    shown,
    doc,
    layout,
    parts,
    openKey,
    offer,
    isSketched,
  ]);

  // Parts the opened element's solid no longer has, after an undo or an edit under it, leave the selection; a move
  // under way is not such an edit, since the document does not have it yet.
  useEffect(() => {
    if (!parts || reshaping.current || moved?.doc === doc) {
      return;
    }
    // An element an undo or a peer took away is no longer open, whatever the host does with the selection.
    if (layout && layout.elements[parts.element] === undefined) {
      onPartsChange?.(undefined);
      return;
    }
    // An element that is not drawn yet offers nothing, and a solid drawn before it can be built is a stand-in: neither
    // says anything of the element's parts.
    const standIn = layout?.elements[parts.element]?.kind === 'solid' && !geometry;
    if (parts.parts.length === 0 || openKey === undefined || standIn || !meshOf(openKey)) {
      return;
    }
    const kept = keptParts(
      parts.parts,
      offer().map(({ part }) => part),
    );
    sameParts(kept, parts.parts) || onPartsChange?.({ element: parts.element, parts: kept });
  }, [parts, openKey, offer, meshOf, moved, doc, layout, geometry, onPartsChange]);

  const [linkFrom, setLinkFrom] = useState<string>();
  useEffect(() => setLinkFrom(undefined), [tool, editing]);
  // The face a drag with the extrude tool would pull, outlined, with the cursor marking it; a drag keeps the one it
  // started with.
  const [hoveredFace, setHoveredFace] = useState<ElementFace>();
  useEffect(() => setHoveredFace(undefined), [tool, editing]);
  // Outlined: that face, or with Select the face of the opened element the pointer is over.
  const outlinedFace = useMemo(
    (): ElementFace | undefined =>
      hoveredFace ??
      (parts && hoveredPart?.part === 'face'
        ? {
            element: parts.element,
            normal: hoveredPart.normal,
            ...(hoveredPart.region ? { region: hoveredPart.region } : {}),
          }
        : undefined),
    [hoveredFace, hoveredPart, parts],
  );
  const hoveredKey = outlinedFace === undefined ? undefined : keys.get(outlinedFace.element)?.key;
  useEffect(() => {
    // The face moves as the drag extrudes it, so its outline is not drawn meanwhile.
    renderer?.hoverFace(extrusion === undefined ? hoveredKey : undefined, outlinedFace?.normal, ringOf(outlinedFace));
  }, [renderer, hoveredKey, outlinedFace, ringOf, extrusion, shown]);
  // The face an extrusion is pulling, from the middle of where it began; its arrow goes out with it.
  const [pulling, setPulling] = useState<{ center: Scene.Vec3; normal: Scene.Vec3 }>();
  // Extrude shows a single-axis arrow on the face it would pull: the selected face, else the one under the pointer.
  useLayoutEffect(() => {
    if (!renderer) {
      return;
    }
    if (tool !== 'extrude') {
      renderer.showFaceArrow(undefined);
      return;
    }
    if (pulling) {
      // The distance is in the edited layout's units; the arrow stands in the world.
      const out = extrusion?.kind === 'extrude' ? extrusion.distance * transform.scale : 0;
      const { center, normal } = pulling;
      renderer.showFaceArrow({
        point: { x: center.x + normal.x * out, y: center.y + normal.y * out, z: center.z + normal.z * out },
        normal,
      });
      return;
    }
    const target = face ?? hoveredFace;
    const center = target && centerOf(target);
    renderer.showFaceArrow(center && target ? { point: center, normal: target.normal } : undefined);
  }, [renderer, tool, pulling, extrusion, transform, face, hoveredFace, centerOf, shown]);

  // The sketch's edges in the world, as the edited layout's frame draws them: what the pointer is near to.
  const edgesShown = useMemo(
    () =>
      sketch.segments.flatMap(({ id, from, to }) =>
        // An edge cleared below the renderer's cutoff is not drawn, so it cannot be picked by being near.
        (keys.get(id)?.style?.opacity ?? 1) > HIDDEN_OPACITY
          ? [{ id, from: toWorld(transform, from), to: toWorld(transform, to) }]
          : [],
      ),
    [sketch, keys, transform],
  );

  const elementAt = useCallback(
    (point: { x: number; y: number }) => {
      const hit = renderer?.pick(point, { through: drilled });
      const target = hit?.item === undefined ? undefined : targetOf(doc, sceneId, hit.item);
      const element = target?.layout === editing ? target.element : undefined;
      // An edge is a line, with no area for the pointer to be on: one the pointer is near enough to is under it, where
      // nothing is, and before the face it bounds.
      if (hit?.item === undefined || resolved[element ?? '']?.kind === 'face') {
        const near = lineNear(edgesShown, point, toScreen);
        const item = near === undefined ? undefined : keys.get(near)?.key;
        if (near !== undefined && item !== undefined) {
          return { hit: { ...hit, item }, element: near, frame: item.split('/').slice(0, -1).join('/') };
        }
      }
      // The frame a clicked element is drawn in is the one its gizmo and dimming follow.
      const frame = element === undefined || !hit?.item ? undefined : hit.item.split('/').slice(0, -1).join('/');
      return { hit, element, frame };
    },
    [renderer, drilled, doc, sceneId, editing, resolved, edgesShown, keys, toScreen],
  );

  /** The part of the opened element at `point` on screen: a corner near it, else an edge, else the face under it. */
  const partUnder = (point: { x: number; y: number }): Part | undefined => {
    if (!parts) {
      return undefined;
    }
    const { hit, element } = elementAt(point);
    const under = element === parts.element ? faceAt(element, hit)?.face : undefined;
    return partAt(offer(), point, toScreen) ?? (under && facePart(under));
  };

  // What a click with the Line tool does off any face's boundary, as this render has it: the click's handler is kept
  // across renders that change only the camera's snap or the key held.
  const drawLineAt = useRef<(screen: { x: number; y: number }) => void>(undefined);
  const onClick = useCallback(
    (point: { x: number; y: number }, shift: boolean, free = false) => {
      const { hit, element, frame } = elementAt(point);
      frame !== undefined && setFrameHint(frame);
      // In an opened element, Select picks the part under the pointer: a corner near it, else an edge, else the face.
      if (parts && tool === 'select') {
        const picked = partUnder(point);
        if (picked) {
          onPartsChange?.({ element: parts.element, parts: shift ? toggleParts(parts.parts, picked) : [picked] });
          return;
        }
      }
      // A click anywhere else closes it.
      if (parts && element !== parts.element) {
        onPartsChange?.(undefined);
      }
      if (clickCreates(tool, element) && typeof tool === 'object') {
        // A layout that is not drawn has nowhere to put an element; an object may not be placed inside its own parts.
        if (!hit?.point || unplaced || ('place' in tool && placesCycle(doc, editing, tool.place))) {
          return;
        }
        const center = toLocal(transform, groundSnap(hit.point, snap && !free ? SNAP.move : 0));
        const intent: LayoutIntent =
          'create' in tool
            ? {
                kind: 'create',
                element: { id: freeId(layout, tool.create), kind: tool.create, center: restingCenter(center) },
              }
            : {
                kind: 'create',
                element: placedElement(
                  freeId(layout, tool.place),
                  tool.place,
                  modelObject(doc, layout, tool.place),
                  center,
                ),
              };
        onIntent(editing, intent);
        onSelect([intent.element.id]);
        return;
      }
      if (tool === 'line') {
        drawLineAt.current?.(point);
        return;
      }
      if (tool === 'link') {
        if (element === undefined) {
          setLinkFrom(undefined);
        } else if (linkFrom === undefined || linkFrom === element) {
          setLinkFrom(element);
          onSelect([element]);
        } else {
          const id = freeId(layout, 'link');
          onIntent(editing, {
            kind: 'bind',
            link: { id, kind: 'link', source: { node: linkFrom }, target: { node: element } },
          });
          setLinkFrom(undefined);
          onSelect([id]);
        }
        return;
      }
      if (element === undefined) {
        onSelect([]);
      } else if (shift) {
        onSelect(selection.includes(element) ? selection.filter((id) => id !== element) : [...selection, element]);
      } else {
        onSelect([element]);
      }
    },
    [
      elementAt,
      tool,
      unplaced,
      doc,
      transform,
      layout,
      editing,
      linkFrom,
      selection,
      onIntent,
      onSelect,
      snap,
      parts,
      onPartsChange,
      faceAt,
      offer,
      toScreen,
    ],
  );

  const onDoubleClick = useCallback(
    (point: { x: number; y: number }) => {
      const { hit, element } = elementAt(point);
      // An edge or a face of the sketch has no parts to open it to.
      if (element !== undefined && isSketched(element)) {
        onSelect([element]);
        return;
      }
      const target = doubleClickTarget(
        element,
        element === undefined ? undefined : resolved[element]?.parts,
        hit?.normal,
        drilled,
      );
      if (target && 'leave' in target) {
        onSelect([]);
        onPartsChange?.(undefined);
        scene && onEdit(scene.layout);
      } else if (target && 'drill' in target) {
        onSelect([]);
        onPartsChange?.(undefined);
        hit?.item && setFrameHint(hit.item);
        onEdit(target.drill);
      } else if (target) {
        onSelect([target.face.element]);
        // Opened with the face under the pointer as it is drawn, which a side of the bounds stands in for where it is
        // not flat.
        onPartsChange?.(openedTo(faceAt(target.face.element, hit)?.face ?? target.face));
      }
    },
    [elementAt, faceAt, resolved, drilled, scene, onEdit, onSelect, onPartsChange, isSketched],
  );

  // A face drag with the extrude tool: where it started, and the face it started on.
  const extruding = useRef<{
    screen: { x: number; y: number };
    element: string;
    normal: Scene.Vec3;
    point: Scene.Vec3;
    // The face's outline in the world, where it is a region of its side rather than the whole of it.
    profile?: Scene.Vec3[];
    // Read on the press: the preview that follows replaces the solid's mesh.
    thickness?: number;
    // Where the face is along its axis, and the other bodies' bounds it is held flush against.
    side?: number;
    boxes: Record<string, Box>;
  }>(undefined);
  // What a swept base, its height and an extrusion snap to: the minor grid, unless snapping is off or Alt held.
  const step = snap && !alt ? SNAP.move : 0;
  /**
   * The point of another body or a drawn edge the pointer at `end` is near, which a face drag takes its length from:
   * how far along the face's normal it is from the point pressed. None while snapping is off or Alt is held.
   */
  const extrusionInference = useCallback(
    (end: { x: number; y: number }) => {
      const start = extruding.current;
      if (!start || step <= 0 || !renderer) {
        return undefined;
      }
      const itemKey = (id: string) => keys.get(id)?.key ?? (prefix ? `${prefix}/${id}` : id);
      // The body pulled and the preview drawn in its place move with the face, so neither is inferred from.
      const points = renderer.inferencePoints([itemKey(start.element), itemKey(freeId(layout, 'extrude'))]);
      return inferAlong({
        points,
        screen: end,
        toScreen: (point) => project(view, size, point),
        origin: start.point,
        direction: faceNormal(start.normal),
        radius: DETENT_PX,
      });
    },
    [step, renderer, keys, prefix, layout, view, size],
  );
  /**
   * The extrusion the face drag would make with the pointer at `end`, or on its release there when `landing`; undefined
   * for one too short to extrude.
   */
  const extrusionAt = useCallback(
    (end: { x: number; y: number }, landing = false): LayoutIntent | undefined => {
      const start = extruding.current;
      if (!start) {
        return undefined;
      }
      const face = start.normal;
      const from = project(view, size, start.point);
      const to = project(view, size, {
        x: start.point.x + face.x,
        y: start.point.y + face.y,
        z: start.point.z + face.z,
      });
      const length = from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
      if (!from || !to || length < 1e-3) {
        return undefined;
      }
      // The drag's length along the face's normal as the screen shows it.
      const dragPixels =
        ((end.x - start.screen.x) * (to.x - from.x) + (end.y - start.screen.y) * (to.y - from.y)) / length;
      const intent = extrudeIntent({
        id: freeId(layout, 'extrude'),
        target: start.element,
        normal: face,
        dragPixels,
        camera: view,
        viewport: size,
        point: start.point,
        step,
        landing,
        thickness: start.thickness,
        through: start.profile !== undefined,
        boxes: start.boxes,
        side: start.side,
        inferred: extrusionInference(end)?.along,
      });
      // The distance was measured in the world; the layout may be a composite's parts drawn at another scale.
      return intent?.kind === 'extrude'
        ? {
            ...intent,
            distance: Math.round((intent.distance / transform.scale) * 1000) / 1000,
            // Unrounded: the prism stands on the face as the solid has it, which a slanted face's corners rounded to
            // the layout's thousandths are off.
            ...(start.profile ? { profile: start.profile.map((point) => toLayout(transform, point)) } : {}),
          }
        : undefined;
    },
    [view, size, layout, transform, step, extrusionInference],
  );
  /**
   * Shows which other bodies' sides an extrusion's face has come to lie on, or the point it was inferred from, with
   * the pointer at `end`.
   */
  const showFlush = useCallback(
    (intent: LayoutIntent | undefined, end: { x: number; y: number }) => {
      const start = extruding.current;
      const inferred = intent?.kind === 'extrude' ? extrusionInference(end) : undefined;
      const normal = start && faceNormal(start.normal);
      renderer?.showInference(
        start && normal && inferred
          ? {
              point: inferred.point,
              to: {
                x: start.point.x + normal.x * inferred.along,
                y: start.point.y + normal.y * inferred.along,
                z: start.point.z + normal.z * inferred.along,
              },
            }
          : undefined,
      );
      if (!start || start.side === undefined || intent?.kind !== 'extrude' || inferred) {
        renderer?.snapFaces([]);
        return;
      }
      const axis = faceAxis(intent.face);
      if (!axis) {
        renderer?.snapFaces([]);
        return;
      }
      const at = start.side + intent.face[axis] * intent.distance * transform.scale;
      renderer?.snapFaces(step > 0 ? flushWith([at], start.boxes, axis) : []);
    },
    [renderer, transform, step, extrusionInference],
  );
  const onExtrudeEnd = useCallback(
    (end: { x: number; y: number }) => {
      const intent = extrusionAt(end, true);
      extruding.current = undefined;
      setPulling(undefined);
      renderer?.snapFaces([]);
      renderer?.showInference(undefined);
      setExtrusion(intent);
      if (intent?.kind !== 'extrude') {
        return false;
      }
      onIntent(editing, intent);
      onPartsChange?.(undefined);
      onSelect([intent.id]);
      return true;
    },
    [extrusionAt, renderer, editing, onIntent, onSelect, onPartsChange],
  );

  // A line being drawn across a face with the line tool: the face, the regions it is split into and where the line
  // starts, all in the world. A drag ends it on release; a click leaves it `armed`, and the next click ends it.
  const lining = useRef<{
    element: string;
    key: string;
    normal: Scene.Vec3;
    regions: Scene.Vec3[][];
    start: Scene.Vec3;
    armed: boolean;
  }>(undefined);
  // The press that ended an armed line, whose release is no click.
  const lined = useRef(false);
  // A line being drawn click by click free of any face: the points clicked, and the edges each click made.
  const chain = useRef<Chain>(undefined);
  const endLine = useCallback(() => {
    lining.current = undefined;
    chain.current = undefined;
    renderer?.showLine(undefined);
    renderer?.snapPoint(undefined);
  }, [renderer]);
  useEffect(() => endLine(), [tool, editing, endLine]);
  /** Where a line would start with the pointer at `screen`: a point of the boundary of the face under it. */
  const lineStart = (screen: { x: number; y: number }) => {
    const { hit, element } = elementAt(screen);
    const over = element === undefined ? undefined : faceAt(element, hit);
    const start =
      over?.ring && hit?.point
        ? lineStop({
            ring: over.ring,
            point: hit.point,
            pointer: screen,
            toScreen,
            detent: DETENT_PX,
            step: step * transform.scale,
          })
        : undefined;
    return element !== undefined && over && start
      ? { element, key: over.key, normal: over.face.normal, regions: over.regions, start }
      : undefined;
  };
  /** Where the line being drawn would end with the pointer at `screen`; undefined where it would cut nothing in two. */
  const lineEnd = (line: NonNullable<typeof lining.current>, screen: { x: number; y: number }) => {
    const point = planePoint(view, size, screen, { origin: line.start, normal: line.normal });
    const ring = point && regionFor(line.regions, line.start, point, line.normal);
    const end =
      point && ring
        ? lineStop({
            ring,
            point,
            pointer: screen,
            toScreen,
            detent: DETENT_PX,
            step: step * transform.scale,
            anywhere: true,
          })
        : undefined;
    return ring && end && cutsRegion(ring, line.start, end) ? end : undefined;
  };
  /** Stores the line from its start to `end` as a score across the face, in the element's own coordinates. */
  const commitLine = (line: NonNullable<typeof lining.current>, end: Scene.Vec3) => {
    const points = [line.start, end].flatMap((point) => renderer?.toOwn(line.key, point) ?? []);
    const face = renderer?.toOwn(line.key, line.normal, 'normal');
    if (points.length === 2 && face) {
      onIntent(editing, {
        kind: 'create',
        element: scoreElement(freeId(layout, 'score'), { target: line.element, face, points }),
      });
    }
  };
  /**
   * Where a line begun by a click on a face's boundary would end as a score, with the pointer at `screen`: on the
   * boundary under the pointer, or anywhere on it while the pointer is over the face. Undefined where the line runs
   * off the face, which makes it an edge.
   */
  const scoreEnd = (line: NonNullable<typeof lining.current>, screen: { x: number; y: number }) => {
    const end = lineEnd(line, screen);
    const shown = end && toScreen(end);
    const { hit, element } = elementAt(screen);
    const over =
      element === line.element &&
      hit?.normal !== undefined &&
      hit.normal.x * line.normal.x + hit.normal.y * line.normal.y + hit.normal.z * line.normal.z >= 0.999;
    const gap = shown ? Math.hypot(shown.x - screen.x, shown.y - screen.y) : undefined;
    return end && scoresFace(gap, over, DETENT_PX) ? end : undefined;
  };
  /** Draws the line being drawn to where it would end with the pointer at `screen`. */
  const showLine = (line: NonNullable<typeof lining.current>, screen: { x: number; y: number }) => {
    // A drag is a score or nothing; a line a click began may run off the face as an edge.
    const end = line.armed ? scoreEnd(line, screen) : lineEnd(line, screen);
    if (line.armed && !end) {
      showFree(screen, line.start);
      return;
    }
    renderer?.showLine(end ? [line.start, end] : undefined);
    renderer?.snapPoint(end ?? line.start);
  };
  /** The solids drawn in the edited layout: their corners and their edges, in the world. */
  const solidParts = () => {
    const shapes = [...keys].flatMap(([id, item]) => (isSketched(id) ? [] : (shapeOf(id, item.key)?.shape ?? [])));
    return {
      corners: shapes.flatMap(({ points }) => points.map(({ at }) => at)),
      edges: shapes.flatMap(({ edges }) => edges.map(({ ends: [from, to] }) => ({ from, to }))),
    };
  };
  /**
   * Where a free line's point goes for the pointer at `screen`, in the world, and what holds it there: something drawn
   * or a solid's corner or edge that the pointer is near, a world axis from the line's last point `from`, the face of
   * a solid under the pointer, or the work plane.
   */
  const sketchAim = (screen: { x: number; y: number }, from?: Scene.Vec3): Aim | undefined => {
    const solids = solidParts();
    const { hit, element } = elementAt(screen);
    const onSolid = element !== undefined && !isSketched(element) && hit?.item !== undefined;
    return aimPoint({
      pointer: screen,
      toScreen,
      points: [...edgesShown.flatMap(({ from, to }) => [from, to]), ...solids.corners],
      edges: [...edgesShown, ...solids.edges],
      last: from,
      held: heldAxis.current,
      onLine: (origin, direction) => axisPoint(view, size, screen, origin, direction),
      face: onSolid && hit?.point && hit.normal ? { point: hit.point, normal: hit.normal } : undefined,
      ground: planePoint(view, size, screen, plane),
      step: step * transform.scale,
      detent: DETENT_PX,
      reach: EDGE_REACH_PX,
    });
  };
  /** Draws the line a free line's next point would add from `from`, in its axis's colour where it is held to one. */
  const showFree = (screen: { x: number; y: number }, from?: Scene.Vec3) => {
    const aim = sketchAim(screen, from);
    renderer?.showLine(from && aim ? [from, aim.point] : undefined, aim?.axis && AXIS_COLORS[aim.axis]);
    renderer?.snapPoint(aim?.point ?? from);
  };
  // The line being drawn follows the layout: a click whose edges an undo took away is taken off its end.
  useEffect(() => {
    chain.current = chain.current && chainNow(chain.current, layout?.elements ?? {});
  }, [layout]);
  /** The last point of the free line being drawn, in the world. */
  const chainEnd = (): Scene.Vec3 | undefined => {
    const points = chain.current?.points;
    return points && toWorld(transform, points[points.length - 1]);
  };
  /** Marks where the pointer at `screen` would put a free line's next point, and draws the segment it would add. */
  const showChain = (screen: { x: number; y: number }) => showFree(screen, chainEnd());
  /** A click with the Line tool off any face's boundary: it starts a free line, or draws its next segment. */
  const sketchClick = (screen: { x: number; y: number }) => {
    const world = sketchAim(screen, chainEnd())?.point;
    if (!world || layout?.dim !== '3d') {
      return;
    }
    const point = toLayout(transform, world);
    const current = chain.current;
    if (!current) {
      // Nothing is drawn until the line has two points; nothing stays selected while one is drawn.
      chain.current = { points: [point], made: [] };
      onSelect([]);
      showChain(screen);
      return;
    }
    const stepped = chainClick({
      chain: current,
      sketch,
      // A solid's edges are sides a loop may run along.
      sides: solidParts().edges.map(({ from, to }) => ({
        from: toLayout(transform, from),
        to: toLayout(transform, to),
      })),
      point,
      normal: plane.normal,
      nextId: chainNamer(current, layout.elements),
    });
    const intent = stepped.drawn && drawnIntent(stepped.drawn, layout.elements);
    intent && onIntent(editing, intent);
    chain.current = stepped.chain;
    if (stepped.chain) {
      showChain(screen);
    } else {
      // A click that closed a loop made a face of it, which ends the line.
      endLine();
    }
  };
  // Published once committed, since a render React discards must not replace what a click calls.
  useLayoutEffect(() => {
    drawLineAt.current = sketchClick;
  });

  const press = useRef<{ x: number; y: number }>(undefined);
  // A press with Select on empty space, or anywhere while an element is opened: where it was, how its hits change the
  // selection, and whether they are the opened element's parts or whole elements. Past the click slop it is `sweeping`
  // a marquee, whose box on screen is `band`.
  const marquee = useRef<{
    from: { x: number; y: number };
    mode: MarqueeMode;
    sweeping: boolean;
    level: 'elements' | 'parts';
  }>(undefined);
  const [band, setBand] = useState<Bounds>();
  const endMarquee = useCallback(() => {
    marquee.current = undefined;
    setBand(undefined);
  }, []);
  useEffect(() => endMarquee(), [tool, editing, endMarquee]);
  /**
   * The elements under a marquee: those of the frame being edited through, else of the first other frame that draws
   * any under it, which becomes the frame edited through, as a click on one of its elements makes it.
   */
  const sweptBy = (box: Bounds): string[] => {
    const under = (items: ReadonlyMap<string, RenderItem>) =>
      marqueeHits(
        [...items].flatMap(([id, item]) => {
          const bounds = renderer?.bounds(item.key);
          return bounds ? [{ id, box: bounds }] : [];
        }),
        box,
        toScreen,
      );
    const own = under(keys);
    if (own.length > 0) {
      return own;
    }
    for (const [frame, items] of frames) {
      const hits = frame === prefix ? [] : under(items);
      if (hits.length > 0) {
        setFrameHint(frame);
        return hits;
      }
    }
    return [];
  };
  // Drag to create or place: the base is swept on the ground, then (but for a sphere or a locked aspect) the pointer
  // sets the height until a click fixes it; a plain click places the default size instead.
  const sizing = useRef<
    | { phase: 'base'; shape: Shape; id: string; from: Scene.Vec3; base?: GroundBase }
    | { phase: 'height'; shape: Shape; id: string; base: GroundBase; startY: number }
  >(undefined);
  /** The element a drag makes over `base`: a created shape, or a placed object at its own proportions if locked. */
  const sized = (shape: Shape, id: string, base: GroundBase, height: number | undefined): Scene.Element3D =>
    shape.kind === 'create'
      ? createdElement(id, shape.type, base, height)
      : placedOnBase(id, shape.object, shape.definition, base, height);
  /** The layout units along x and z that `DETENT_PX` spans at `ground`, within which a swept corner holds on a line. */
  const sweepHold = (ground: Scene.Vec3) => {
    const along = (direction: Scene.Vec3) => {
      const pixels = (screenLength(view, size, ground, direction) ?? 0) * transform.scale;
      return pixels > 0 ? DETENT_PX / pixels : 0;
    };
    return { x: along({ x: 1, y: 0, z: 0 }), z: along({ x: 0, y: 0, z: 1 }) };
  };
  /** The element a height drag makes with the pointer at `clientY`: held near a step while moving, on one when `landing`. */
  const sizedHeight = (
    current: { shape: Shape; id: string; base: GroundBase; startY: number },
    clientY: number,
    landing = false,
  ) =>
    // The height is measured in the world, and the edited layout may be a composite's parts at another scale.
    sized(
      current.shape,
      current.id,
      current.base,
      dragHeight(current.base, (current.startY - clientY) / transform.scale, view, size, step, landing),
    );
  const oneStep = (shape: Shape) =>
    shape.kind === 'create'
      ? sizesInOneStep(shape.type)
      : sizesInOneStep(shape.definition?.kind ?? '', shape.definition);
  const committed = useRef(false);
  const cancelSizing = () => {
    sizing.current = undefined;
    setDraft(undefined);
  };
  const commitDraft = (element: Scene.Element3D) => {
    // The draft stays drawn until the layout has the element.
    sizing.current = undefined;
    setDraft(element);
    onIntent(editing, { kind: 'create', element });
    onSelect([element.id]);
  };
  /** Whether the pointer has left the press by more than a click's jitter. */
  const pastSlop = (event: { clientX: number; clientY: number }) => {
    const start = press.current;
    return start !== undefined && Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP;
  };
  const local = (event: { clientX: number; clientY: number }) => {
    const rect = containerRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  // A press on a body with Move: what slides, on the plane through where it was grabbed, parallel to the work plane.
  const moving = useRef<{
    ids: string[];
    // Their drawn items, which a pick looks past to see what the pointer is over.
    keys: string[];
    grab: Scene.Vec3;
    plane: WorkPlane;
    // The moving bodies' world bounds together.
    box: Box;
    selected: boolean;
    // Where the pointer last was, so holding an axis key takes effect without a move.
    screen?: { x: number; y: number };
  }>(undefined);
  /**
   * The move a body drag makes with the pointer at `screen`, held as it goes or landed: on the drag's plane, or along the
   * one axis a held X, Y or Z key picks; magnetised to the face or point of another body the pointer is over.
   */
  const moveAt = (current: NonNullable<typeof moving.current>, screen: { x: number; y: number }, landing = false) => {
    const axis = heldAxis.current;
    const unit = axis && { x: axis === 'x' ? 1 : 0, y: axis === 'y' ? 1 : 0, z: axis === 'z' ? 1 : 0 };
    const point = unit
      ? axisPoint(view, size, screen, current.grab, unit)
      : planePoint(view, size, screen, current.plane);
    if (!point) {
      return undefined;
    }
    const along = (direction: Scene.Vec3) => {
      const pixels = screenLength(view, size, current.grab, direction) ?? 0;
      return pixels > 0 ? DETENT_PX / pixels : 0;
    };
    // Snapping off (or Alt held) frees the body from what the pointer is over as well as the grid.
    const hit = step > 0 ? renderer?.pick(screen, { through: drilled, skip: current.keys }) : undefined;
    const over = hit?.item === undefined || !hit.normal ? undefined : { key: hit.item, normal: axisOf(hit.normal) };
    const overBox = over && renderer?.bounds(over.key);
    const overAxis = over && (over.normal.x !== 0 ? 'x' : over.normal.y !== 0 ? 'y' : 'z');
    const near =
      over && overBox
        ? nearestOnScreen(facePoints(overBox, over.normal), screen, (at) => project(view, size, at), DETENT_PX)
        : undefined;
    // Any other body's corner or edge's middle, or a drawn edge's end or middle, the pointer is near: along a held axis
    // the move takes its length from it, ahead of the sides and the grid; free, the grab point is held on it.
    const points = step > 0 ? (renderer?.inferencePoints(current.keys) ?? []) : [];
    const inferred =
      points.length > 0
        ? inferAlong({
            points,
            screen,
            toScreen: (at) => project(view, size, at),
            origin: current.grab,
            direction: unit ?? { x: 0, y: 0, z: 0 },
            radius: DETENT_PX,
          })
        : undefined;
    const held = unit && inferred ? inferred : undefined;
    const delta =
      held && unit
        ? { x: unit.x * held.along, y: unit.y * held.along, z: unit.z * held.along }
        : planeMove({
            delta: { x: point.x - current.grab.x, y: point.y - current.grab.y, z: point.z - current.grab.z },
            box: current.box,
            grab: current.grab,
            axes: axis ? [axis] : planeAxes(current.plane),
            step,
            detent: { x: along({ x: 1, y: 0, z: 0 }), y: along({ x: 0, y: 1, z: 0 }), z: along({ x: 0, y: 0, z: 1 }) },
            point: near ?? (unit ? undefined : inferred?.point),
            face:
              overBox && over && overAxis
                ? { axis: overAxis, at: over.normal[overAxis] > 0 ? overBox.max[overAxis] : overBox.min[overAxis] }
                : undefined,
            landing,
          });
    // The move was measured in the world; the layout may be a composite's parts drawn at another scale.
    const toLayout = (value: number) => Math.round((value / transform.scale) * 1000) / 1000 + 0;
    const offset = { x: toLayout(delta.x), y: toLayout(delta.y), z: toLayout(delta.z) };
    const intent: LayoutIntent = { kind: 'move', ids: current.ids, delta: offset };
    return {
      intent,
      still: offset.x === 0 && offset.y === 0 && offset.z === 0,
      // What the pointer is over is shown, so what the body is held to reads before the release.
      show: () => {
        renderer?.showInference(
          held && {
            point: held.point,
            to: { x: current.grab.x + delta.x, y: current.grab.y + delta.y, z: current.grab.z + delta.z },
          },
        );
        renderer?.snapFaces(over && !held ? [over] : []);
        held || renderer?.snapPoint(near ?? (unit ? undefined : inferred?.point));
        renderer?.showAxisGuide(axis ? { origin: current.grab, axis } : undefined);
      },
    };
  };
  const endMoveGuides = () => {
    renderer?.snapFaces([]);
    renderer?.showInference(undefined);
    renderer?.snapPoint(undefined);
    renderer?.showAxisGuide(undefined);
  };
  /** Draws a body drag with the pointer at `screen`. */
  const dragBody = (body: NonNullable<typeof moving.current>, screen: { x: number; y: number }) => {
    body.screen = screen;
    const next = moveAt(body, screen);
    if (next) {
      setMoved({ intent: next.intent, doc });
      next.show();
    }
  };
  // A key held or let go part way through a drag takes effect at once.
  redrag.current = () => {
    const body = moving.current;
    body?.selected && body.screen && dragBody(body, body.screen);
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className={mx(
        'relative dx-fill overflow-hidden bg-(--surface-bg) touch-none outline-none',
        (tool === 'orbit' || commandHeld) && 'cursor-grab',
        !commandHeld && hoveredFace !== undefined && 'cursor-move',
        !commandHeld && tool === 'line' && 'cursor-crosshair',
        classNames,
      )}
      data-testid='scene.3d.editor'
      data-selection={selection.join(' ')}
      data-opened={parts?.element ?? ''}
      data-solids={geometry ? 'ready' : ''}
      data-edges={sketch.segments.length}
      data-faces={sketch.faces.length}
      data-debug={debug ? 'on' : ''}
      data-hover={hoveredPart ? partKey(hoveredPart) : ''}
      data-parts={(parts?.parts ?? []).map(partKey).join(' ')}
      data-editing={editing}
      onPointerDown={(event) => {
        if (!onScene(event.nativeEvent)) {
          return;
        }
        // A press focuses the editor so Delete and the shortcuts reach it, as in 2D, unless Babylon has focused its canvas:
        // taking focus from the canvas blurs it, which Babylon reads as the button's release and so ends a gizmo drag.
        if (!event.currentTarget.contains(document.activeElement)) {
          event.currentTarget.focus({ preventScroll: true });
        }
        renderer?.takeDrag();
        press.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : undefined;
        // The click that fixes a dragged shape's height commits it, and is no other click.
        if (sizing.current?.phase === 'height' && event.button === 0) {
          // The height lands on the grid, as a 2D resize does on release.
          commitDraft(sizedHeight(sizing.current, event.clientY, true));
          committed.current = true;
          return;
        }
        const shape: Shape | undefined =
          typeof tool !== 'object'
            ? undefined
            : 'create' in tool
              ? { kind: 'create', type: tool.create }
              : placesCycle(doc, editing, tool.place)
                ? undefined
                : { kind: 'place', object: tool.place, definition: modelObject(doc, layout, tool.place) };
        if (shape && event.button === 0 && !isHandDrag(event) && !unplaced) {
          const screen = local(event);
          const ground = clickCreates(tool, elementAt(screen).element)
            ? planePoint(view, size, screen, plane)
            : undefined;
          if (ground) {
            sizing.current = {
              phase: 'base',
              shape,
              id: freeId(layout, shape.kind === 'create' ? shape.type : shape.object),
              from: toLocal(transform, ground),
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }
        }
        // With Select, a press on empty space may sweep a marquee; within a click's slop it is still a click, which clears.
        // In an opened element the sweep picks its parts, and starts anywhere: a part in the middle of the body has no
        // empty space beside it.
        const level = openKey === undefined ? 'elements' : 'parts';
        marquee.current =
          dragSelects(tool) &&
          event.button === 0 &&
          !isHandDrag(event) &&
          (level === 'parts' || elementAt(local(event)).element === undefined)
            ? { from: local(event), mode: marqueeMode(event), sweeping: false, level }
            : undefined;
        // With Move, a press on a body (not on the gizmo, which takes its own press) slides it on its plane; within a
        // click's slop it is still a click, which selects.
        // While the gizmo stands on an opened element's parts it is they that move, so a body is not slid from under them.
        if (tool === 'move' && event.button === 0 && !isHandDrag(event) && !handled.current) {
          const screen = local(event);
          const { hit, element } = renderer?.overGizmo(screen)
            ? { hit: undefined, element: undefined }
            : elementAt(screen);
          const ids =
            element === undefined
              ? []
              : selection.includes(element)
                ? selection.filter((id) => keys.has(id))
                : [element];
          const moveKeys = ids.flatMap((id) => keys.get(id)?.key ?? []);
          const bounds = moveKeys.flatMap((key) => renderer?.bounds(key) ?? []);
          if (hit?.point && bounds.length > 0) {
            const lowest = (axis: 'x' | 'y' | 'z') => Math.min(...bounds.map(({ min }) => min[axis]));
            const highest = (axis: 'x' | 'y' | 'z') => Math.max(...bounds.map(({ max }) => max[axis]));
            moving.current = {
              ids,
              grab: hit.point,
              plane: planeThrough(plane, hit.point),
              box: {
                min: { x: lowest('x'), y: lowest('y'), z: lowest('z') },
                max: { x: highest('x'), y: highest('y'), z: highest('z') },
              },
              keys: moveKeys,
              selected: false,
            };
            setMoved(undefined);
            event.currentTarget.setPointerCapture(event.pointerId);
          }
        }
        // With Line, a press on the boundary of a face starts a line there, and a press ends one a click started.
        if (tool === 'line' && event.button === 0 && !isHandDrag(event)) {
          const screen = local(event);
          const line = lining.current;
          if (line?.armed) {
            const end = scoreEnd(line, screen);
            if (end) {
              commitLine(line, end);
              endLine();
            } else {
              // Off the face it began on, the line is an edge from there: a free line whose first point is its start.
              endLine();
              chain.current = { points: [toLayout(transform, line.start)], made: [] };
              drawLineAt.current?.(screen);
            }
            lined.current = true;
          } else if (!chain.current) {
            // A free line under way takes the click wherever it lands; otherwise one on a face's boundary scores it.
            const start = lineStart(screen);
            lining.current = start && { ...start, armed: false };
            start && event.currentTarget.setPointerCapture(event.pointerId);
          }
        }
        // With the command key held a left drag moves the camera, whatever the tool, so it starts no tool gesture.
        if (tool === 'extrude' && event.button === 0 && !isHandDrag(event)) {
          const screen = local(event);
          const { hit, element } = elementAt(screen);
          // A selected face is the one extruded, wherever the drag starts; then the face whose arrow is pressed; otherwise
          // the face pressed on.
          const onArrow = !face && hoveredFace !== undefined && renderer?.overGizmo(screen) === true;
          const pressed = element === undefined ? undefined : faceAt(element, hit)?.face;
          const pulled = face ?? (onArrow ? hoveredFace : pressed);
          const key = pulled === undefined ? undefined : keys.get(pulled.element)?.key;
          const normal = pulled?.normal;
          const center = pulled && centerOf(pulled);
          if (pulled && key !== undefined && normal && center) {
            const axis = faceAxis(normal);
            const profile = ringOf(pulled);
            const mesh = profile && meshOf(key);
            // A face pressed on is pulled from where it was pressed, so the drag reads at that depth; else from its middle.
            const point = pulled === pressed && hit?.point ? hit.point : center;
            extruding.current = {
              screen,
              element: pulled.element,
              normal,
              point,
              ...(profile ? { profile } : {}),
              // A region goes as deep as the solid does behind it; a whole side, as far as the solid is thick.
              thickness: mesh ? faceDepth(mesh, normal, center) : renderer?.extent(key, normal),
              ...(axis ? { side: center[axis] } : {}),
              boxes: axis ? (renderer?.itemBounds([key]) ?? {}) : {},
            };
            setPulling({ center, normal });
          } else {
            extruding.current = undefined;
          }
          extruding.current && event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        if (tool === 'select' && parts) {
          // Nothing is under the pointer to pick while a button is held: a sweep or a press is under way.
          const next = event.buttons === 0 && onScene(event.nativeEvent) ? partUnder(local(event)) : undefined;
          setHoveredPart((current) => (current && next && samePart(current, next) ? current : next));
        }
        const sweep = marquee.current;
        if (sweep) {
          // A button let go where its release was never reported (off the window) ends the sweep.
          if (!(event.buttons & 1)) {
            endMarquee();
          } else if (sweep.sweeping || pastSlop(event)) {
            if (!sweep.sweeping) {
              sweep.sweeping = true;
              // Captured, so the sweep goes on over the panels and its release reaches the editor.
              event.currentTarget.setPointerCapture(event.pointerId);
            }
            setBand(boundsFromPoints(sweep.from, local(event)));
          }
          return;
        }
        if (tool === 'line') {
          const line = lining.current;
          if (line) {
            // Within the click slop a press is still a click, which leaves the line to be ended by the next.
            (line.armed || pastSlop(event)) && showLine(line, local(event));
          } else if (event.buttons === 0) {
            // The point a line would start from is marked, so where it can start reads before the press: on a face's
            // boundary a score's, anywhere else a free line's; a free line under way shows its next segment too.
            const start = chain.current ? undefined : lineStart(local(event))?.start;
            if (start) {
              renderer?.showLine(undefined);
              renderer?.snapPoint(start);
            } else {
              showChain(local(event));
            }
          }
          return;
        }
        // The arrow stands off its face, so the pointer on it keeps that face.
        if (tool === 'extrude' && event.buttons === 0 && !renderer?.overGizmo(local(event))) {
          const { hit, element } = elementAt(local(event));
          const over = element === undefined ? undefined : faceAt(element, hit)?.face;
          const next = extrudesFace(tool, over, face) ? over : undefined;
          setHoveredFace((current) => (sameFace(current, next) ? current : next));
        }
        if (extruding.current) {
          const intent = extrusionAt(local(event));
          setExtrusion(intent);
          showFlush(intent, local(event));
          return;
        }
        const body = moving.current;
        if (body && event.buttons & 1) {
          if (!pastSlop(event)) {
            return;
          }
          // A body dragged unselected is selected as it goes, so its gizmo and bounds follow it.
          if (!body.selected) {
            body.selected = true;
            const same = body.ids.length === selection.length && body.ids.every((id) => selection.includes(id));
            same || onSelect(body.ids);
          }
          dragBody(body, local(event));
          return;
        }
        const current = sizing.current;
        if (!current) {
          return;
        }
        if (current.phase === 'base' && event.buttons & 1) {
          // Within the click slop the press is still a click, which makes the default size, not a base to sweep.
          if (!pastSlop(event)) {
            return;
          }
          const ground = planePoint(view, size, local(event), plane);
          const base = ground && dragBase(current.from, toLocal(transform, ground), step, sweepHold(ground));
          sizing.current = { ...current, base: base ?? undefined };
          setDraft(
            base
              ? sized(current.shape, current.id, base, oneStep(current.shape) ? undefined : step || FLAT)
              : undefined,
          );
        } else if (current.phase === 'height') {
          // The height is measured in the world, and the edited layout may be a composite's parts at another scale.
          setDraft(sizedHeight(current, event.clientY));
        }
      }}
      onPointerUp={(event) => {
        if (committed.current) {
          committed.current = false;
          press.current = undefined;
          return;
        }
        if (lined.current) {
          lined.current = false;
          press.current = undefined;
          return;
        }
        const sweep = marquee.current;
        if (sweep) {
          endMarquee();
          // A sweep is not a click: what is under it becomes, joins or leaves the selection.
          if (sweep.sweeping) {
            press.current = undefined;
            const box = boundsFromPoints(sweep.from, local(event));
            if (sweep.level === 'parts' && parts) {
              // The element stays open whatever the sweep finds, so a miss does not throw the user out of it.
              const hits: Part[] = sweptParts(offer(), box, toScreen);
              onPartsChange?.({
                element: parts.element,
                parts: marqueeSelection(parts.parts, hits, sweep.mode, partKey),
              });
              return;
            }
            const next = marqueeSelection(selection, sweptBy(box), sweep.mode);
            parts && !next.includes(parts.element) && onPartsChange?.(undefined);
            onSelect(next);
            return;
          }
        }
        const line = lining.current;
        if (line && !line.armed) {
          if (pastSlop(event)) {
            const end = lineEnd(line, local(event));
            end && commitLine(line, end);
            endLine();
          } else {
            line.armed = true;
          }
          press.current = undefined;
          return;
        }
        const body = moving.current;
        if (body) {
          moving.current = undefined;
          endMoveGuides();
          if (pastSlop(event)) {
            press.current = undefined;
            // The body lands on the grid or flush, and stays drawn there until the document has the move: one undo.
            const next = moveAt(body, local(event), true);
            if (next && !next.still) {
              setMoved({ intent: next.intent, doc });
              onIntent(editing, next.intent);
            } else {
              setMoved(undefined);
            }
            return;
          }
          setMoved(undefined);
        }
        const current = sizing.current;
        if (current?.phase === 'base') {
          // The swept corner lands on the grid on release, as a 2D sweep does.
          const ground = planePoint(view, size, local(event), plane);
          const base = !pastSlop(event)
            ? undefined
            : ground
              ? dragBase(current.from, toLocal(transform, ground), step)
              : current.base;
          if (base) {
            press.current = undefined;
            if (oneStep(current.shape)) {
              commitDraft(sized(current.shape, current.id, base, undefined));
            } else {
              sizing.current = { phase: 'height', shape: current.shape, id: current.id, base, startY: event.clientY };
              setDraft(sized(current.shape, current.id, base, step || FLAT));
            }
            return;
          }
          // Too short to sweep a base: a click, which places the default size.
          cancelSizing();
        }
        // A face drag, a sweep or a press on a body captured the pointer, so its release targets the editor, not the
        // canvas: it began on the scene.
        const faceDrag = extruding.current !== undefined;
        if (!faceDrag && !body && current?.phase !== 'base' && !onScene(event.nativeEvent)) {
          return;
        }
        // A face drag that extruded is not a click; one too short to extrude selects, as a click does.
        if (faceDrag && onExtrudeEnd(local(event))) {
          press.current = undefined;
          return;
        }
        const start = press.current;
        const moved = pastSlop(event);
        press.current = undefined;
        // A gizmo drag, however short, is not a click.
        const dragged = renderer?.takeDrag() || renderer?.dragging;
        if (start && !moved && !dragged && clickSelects(tool)) {
          onClick(local(event), event.shiftKey, event.altKey);
        }
      }}
      // An Extrude press captures the pointer, so its double-click targets the editor itself rather than the canvas.
      onDoubleClick={(event) => {
        if (!onScene(event.nativeEvent) && event.target !== event.currentTarget) {
          return;
        }
        // A double-click ends a free line where its first click put a point; it opens nothing.
        if (chain.current) {
          endLine();
          return;
        }
        onDoubleClick(local(event));
      }}
      onPointerLeave={() => {
        setHoveredFace(undefined);
        setHoveredPart(undefined);
        if (tool === 'line' && !lining.current) {
          renderer?.snapPoint(undefined);
          renderer?.showLine(undefined);
        }
      }}
      onContextMenu={(event) => {
        if (!onScene(event.nativeEvent) || !onContextMenu) {
          return;
        }
        event.preventDefault();
        const at = local(event);
        const { element } = elementAt(at);
        const next = menuSelection(selection, element);
        if (next.length !== selection.length || next.some((id, index) => id !== selection[index])) {
          onSelect(next);
        }
        onContextMenu(at, element === undefined ? 'canvas' : 'element');
      }}
      onKeyDown={(event) => {
        // A key typed in a panel (a form field) is the panel's; one on the scene's own canvas (which Babylon focuses) is ours.
        if (event.target !== event.currentTarget && event.target !== canvasRef.current) {
          return;
        }
        // A gizmo drag has no way back short of its release, and the gizmo is on the selection.
        if (event.key === 'Escape' && renderer?.dragging) {
          return;
        }
        // Escape backs out of whatever is innermost, as in 2D: a gesture, then an opened element, the selection, the composite.
        if (event.key === 'Escape' && sizing.current) {
          cancelSizing();
        } else if (event.key === 'Escape' && marquee.current?.sweeping) {
          // The selection is as it was: a sweep changes it only on release.
          press.current = undefined;
          endMarquee();
        } else if (event.key === 'Escape' && (lining.current || chain.current)) {
          // A free line stays as far as it was drawn: its points are written already.
          press.current = undefined;
          endLine();
        } else if (event.key === 'Escape' && moving.current) {
          moving.current = undefined;
          press.current = undefined;
          endMoveGuides();
          setMoved(undefined);
        } else if (event.key === 'Escape' && extruding.current) {
          extruding.current = undefined;
          press.current = undefined;
          setPulling(undefined);
          setExtrusion(undefined);
          renderer?.snapFaces([]);
          renderer?.showInference(undefined);
        } else if (event.key === 'Escape' && parts) {
          onPartsChange?.(undefined);
        } else if (event.key === 'Escape' && selection.length > 0) {
          onSelect([]);
        } else if (event.key === 'Escape' && drilled && scene) {
          onSelect([]);
          onEdit(scene.layout);
        } else if ((event.key === 'Delete' || event.key === 'Backspace') && selection.length > 0) {
          const action = deleteAction(parts, parts ? offer() : []);
          if (action.kind === 'elements') {
            onIntent(editing, { kind: 'delete', ids: selection });
            onSelect([]);
          } else if (action.kind === 'erase' && parts && !readonly) {
            // The faces selected of the opened element, and those at its selected edges and points, are erased, not
            // the element: it stays, open there.
            const ids = freeIds(layout?.elements ?? {}, 'erase', action.faces.length);
            const intent = eraseIntent({
              ids,
              target: parts.element,
              faces: action.faces.map((part) => {
                const ring = ringOf({ element: parts.element, ...part });
                return { normal: part.normal, ...(ring ? { ring } : {}) };
              }),
              transform,
            });
            const last = ids[ids.length - 1];
            if (intent && last !== undefined) {
              // Drawn until the document has it, so the solid it opens is there to stay open.
              setMoved({ intent, doc });
              onIntent(editing, intent);
              onSelect([last]);
              onPartsChange?.({ element: last, parts: [] });
            }
          }
        } else if (keyAction(event) === 'selectAll') {
          // Left to the browser, the chord selects the page's text, the panels' labels included.
          event.preventDefault();
          onSelect([...keys.keys()]);
        }
      }}
    >
      <canvas ref={canvasRef} className='dx-cover dx-fill block outline-none' />
      {band && (
        <svg className='dx-cover dx-fill pointer-events-none'>
          <Marquee bounds={band} />
        </svg>
      )}
      {size.width > 0 && <SceneLabels items={shown.items} camera={view} viewport={size} theme={look} mode={mode} />}
      {children}
    </div>
  );
};
