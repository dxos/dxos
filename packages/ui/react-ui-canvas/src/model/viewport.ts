//
// Copyright 2026 DXOS.org
//

import type { ReactNode } from 'react';

import { type LayoutIntent, type ModelIntent, type Scene } from '@dxos/scene';

//
// The viewport contract: what a dimension's viewport draws and how it reports gestures. The engine and the 3D renderer
// implement it, so it lives with them; the editor's dimension config names a viewport of this shape.
//

type Point = { x: number; y: number };

/** The tool in hand: its id, and for `place` the model object it places. */
export type ActiveTool = { id: string; object?: string };

type Vec3 = { x: number; y: number; z: number };

/**
 * A part of an element that is selected on its own (3D; 2D has none), in the element's own coordinates so it moves
 * with it. A face is named by the outward normal it was picked by and, where it is not the whole of that side of the
 * element (a part a line across the side cut off, or a face a cut left), by its outline as `region`; an edge by its two
 * ends, in either order; a point by where it is.
 */
export type Part =
  | { part: 'face'; normal: Vec3; region?: readonly Vec3[] }
  | { part: 'edge'; ends: readonly [Vec3, Vec3] }
  | { part: 'point'; at: Vec3 };

/** The opened element and the parts of it that are selected: none while it is only open. */
export type PartSelection = { element: string; parts: readonly Part[] };

/**
 * What the dimension's viewport draws and how it reports gestures: every edit is an intent (a drag's in-flight state a
 * preview, written once on release), so the editor core records, undoes and shares them the same way in 2D and 3D.
 */
export type ViewportProps<C = unknown> = {
  document: Scene.SceneDocument;
  scene: string;
  /** The open layout; the scene's own when undefined. */
  editing?: string;
  /** The drill path to the open layout, the scene's own layout first; empty while the scene's own is open. */
  path?: readonly string[];
  selection: readonly string[];
  tool: ActiveTool;
  readonly: boolean;
  /** Drawn as a picture (a card, section or slide): framed to fit, no gestures or grid, and only the chrome given. */
  picture?: boolean;
  /** The grid drawn, and snapping (both follow the display panel). */
  grid: boolean;
  snap: boolean;
  /** The axes through the origin drawn. */
  axes?: boolean;
  /** A debugging aid: the hidden geometry drawn (3D: every edge of every triangle, over the bodies). */
  debug?: boolean;
  /** 2D's guides: on a lattice, its cells. */
  guides?: boolean;
  /** The look's id (a default style catalog). */
  theme: string;
  /** The element opened to its parts, and those selected (3D). */
  parts?: PartSelection;
  camera?: C;
  onSelect: (ids: string[]) => void;
  /** The viewport changed the tool itself (a create tool giving way to select once it has made its element). */
  onToolChange?: (tool: ActiveTool) => void;
  onIntent: (layout: string, intent: LayoutIntent) => void;
  /** Writes a model edit (an object a new composite places); returns its problems. */
  onModelIntent?: (intent: ModelIntent) => readonly string[];
  /** Runs `change`, recording the intents it writes as one undo step (a new portal: its element, scene and object). */
  onTransaction?: (change: () => void) => void;
  onPreview: (layout: string | undefined, intent?: LayoutIntent) => void;
  /**
   * Opens a layout by its drill path, the scene's own layout first (a double-clicked frame, or one zoomed into until it
   * fills the view); an empty path goes back to the scene's own.
   */
  onEdit: (path: readonly string[]) => void;
  onContextMenu: (at: Point, kind: 'element' | 'canvas') => void;
  onPartsChange?: (parts: PartSelection | undefined) => void;
  onCameraChange?: (camera: C) => void;
  /** The camera on screen whenever it moves, including a fit the viewport made itself, which `onCameraChange` omits. */
  onViewCamera?: (camera: C) => void;
  onResize?: (size: { width: number; height: number }) => void;
  /** The floating panels, drawn over the scene. */
  children?: ReactNode;
};

/** What a mode sees of the editor when it constrains an edit. */
export type ConstrainContext = {
  snap: boolean;
  /** Whether a lattice layout snaps to its cells rather than the grid; the cells unless set. */
  lattice?: boolean;
};

/**
 * A layout mode's rule: `intent` rewritten so `layout` keeps the mode (snapped onto a lattice, re-placed by a solver),
 * or undefined when the mode refuses it.
 */
export type ConstrainIntent = (
  layout: Scene.LayoutRecord,
  intent: LayoutIntent,
  context: ConstrainContext,
) => LayoutIntent | undefined;
