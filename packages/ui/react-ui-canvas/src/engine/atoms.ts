//
// Copyright 2026 DXOS.org
//

//
// Per-view ephemeral state (§4): selection, hover, drag, camera and the scene path live in atoms
// owned by the view, never in the model, so two views of one scene stay independent.
//

import * as Atom from 'effect/reactivity/Atom';

import { type Clock, createClock } from '@dxos/animation';
import {
  type Bounds,
  type ElementId,
  type Endpoint,
  type LayerId,
  type LinkEnds,
  type LinkId,
  type LinkPath,
  type NodeId,
  type NodeKind,
  type Point,
  type PolylineBend,
  type Side,
  type ViewId,
} from '@dxos/scene';

import { type Camera, type Tool } from '../model/index.ts';
import { type Clipboard, type Inside, type MarqueeMode, type PartKey } from '../utils/index.ts';

export type Handle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export type LinkEnd = 'source' | 'target';

/** The link end a menu was opened on, which it offers a marker for ahead of the link's own commands. */
export type MenuLinkEnd = { link: LinkId; end: LinkEnd };

/**
 * The pointer machine's state. A node gesture (move, resize, create, a spline point) shows its geometry
 * snapped as it goes; a link band follows the pointer exactly and snaps once, as it lands.
 */
export type Drag =
  /** Screen-space pan; `last` is the previous pointer position. */
  | { kind: 'pan'; last: Point }
  /** Marquee in scene coordinates; shift toggles the hits in the selection, alt subtracts them. */
  | { kind: 'marquee'; from: Point; to: Point; mode: MarqueeMode }
  /**
   * Moving the selection; `anchor` is the pressed node's top-left, which is what snaps to the grid,
   * and `delta` the resulting scene-space offset applied transiently to every selected node. With
   * `copy` (⌘ held) the originals stay and copies land at `delta` instead. `raw` is the pointer's own offset, which
   * the nodes follow while the drag is in flight; `delta` is where they land. `into` is the hull the pointer is over
   * (`hull` unset: none), which the drop puts the nodes in; absent (⌥ held, or a copy), the drop keeps their hulls.
   */
  | {
      kind: 'move';
      ids: NodeId[];
      origin: Point;
      anchor: Point;
      delta: Point;
      raw?: Point;
      copy?: boolean;
      into?: { hull?: NodeId };
    }
  /** Resizing one node by a handle; `bounds` is the transient result. */
  | { kind: 'resize'; id: NodeId; handle: Handle; start: Bounds; bounds: Bounds }
  /**
   * Rubber band from a port, or from a free point under a link tool; `target` is set while hovering a
   * valid drop, and the link is then previewed as created. `from` and `to` are where the link is drawn, which
   * a free end snaps to the grid; `press` and `pointer` are where the gesture began and where the pointer is,
   * unsnapped, which is how far it has gone.
   */
  | {
      kind: 'link';
      path: LinkPath;
      source: Endpoint;
      from: Point;
      fromSide: Side;
      to: Point;
      press: Point;
      pointer: Point;
      target?: Endpoint;
    }
  /**
   * Drawing a new node with a tool. `dropped` marks one dragged in from the palette or a host's
   * draggable, which previews as its frame alone: the pointer already carries the drag's own preview.
   */
  | { kind: 'create'; node: NodeKind; from: Point; to: Point; dropped?: boolean }
  /**
   * Drawing a node vertex by vertex (`NodeDef.createFromPoints`): `points` are those placed, in scene coordinates, and
   * `to` the pointer, where the next segment runs. It outlasts each press, ending when the line is finished or dropped.
   */
  | { kind: 'vertices'; node: NodeKind; points: Point[]; to: Point }
  /**
   * Drawing a node in one stroke (`NodeDef.freehand`): `points` are the pointer's path since the press, in scene
   * coordinates. It ends with the press, when the stroke lands as a node.
   */
  | { kind: 'freehand'; node: NodeKind; points: Point[]; times: number[] }
  /**
   * Moving one vertex of a node in vertex edit mode; `points` are all its vertices and `bends` its bent segments, in
   * scene coordinates. With `bend`, it is a control of that segment that moves (`handle` says which), and the
   * vertices stay.
   */
  | {
      kind: 'vertex';
      id: NodeId;
      index: number;
      points: Point[];
      bends: PolylineBend[];
      bend?: number;
      handle?: BendHandle;
    }
  /**
   * Dragging an adjust handle of a parametric shape; `params` are its parameters as the drag has them, and `moved` is
   * set once the pointer moves, so a press released where it began sets nothing.
   */
  | { kind: 'param'; id: NodeId; param: string; params: Readonly<Record<string, number>>; moved?: boolean }
  /** Moving one control point of a spline; `points` is the transient list. */
  | { kind: 'point'; id: LinkId; index: number; points: Point[] }
  /** Re-attaching one end of a link; `fixed` is the other end's resolved port for the rubber band. */
  /** `moved` is set once the pointer moves, so a press released where it began is not a drop. */
  | {
      kind: 'end';
      id: LinkId;
      end: LinkEnd;
      fixed: Point;
      fixedSide: Side;
      to: Point;
      target?: Endpoint;
      moved?: boolean;
    };

/**
 * Whether a move has left where it was pressed: until it does, a press on a selected node is a click, and the
 * selection keeps its outline and handles rather than flickering off and on.
 */
export const isMoving = (drag: Drag | undefined): boolean =>
  drag?.kind === 'move' && drag.raw !== undefined && (drag.raw.x !== 0 || drag.raw.y !== 0);

export type HistoryEntry = { path: ViewId[]; camera: Camera };

/**
 * A composite open on its own (ANIMATION.md §4.3): the view shows its definition scene on a plain background, and
 * `back` is the scene path and camera to return to.
 */
export type Isolation = { composite: ViewId; back: HistoryEntry };

export type ControlPointRef = { link: LinkId; index: number };

/**
 * The node in edit mode, one at a time (`NodeDef.editor`): a text part edited in place (`parts.ts`), or its vertices
 * shown as points to drag, `vertex` the one last pressed. Enter, Escape or a press outside the node leaves it.
 */
/** Which control of a bent segment: the one it leaves its first point toward, or the one a cubic arrives from. */
export type BendHandle = 'control' | 'second';

export type Editing = { id: NodeId; kind: 'label'; part: PartKey } | { id: NodeId; kind: 'vertices'; vertex?: number };

export type CanvasAtoms = {
  camera: Atom.Writable<Camera>;
  path: Atom.Writable<ViewId[]>;
  selection: Atom.Writable<ReadonlySet<ElementId>>;
  hover: Atom.Writable<NodeId | undefined>;
  /** The link under the pointer, which shows its end handles as a selected one does. */
  linkHover: Atom.Writable<LinkId | undefined>;
  /** The layer new shapes and links go on; unset (or a layer the scene does not have), the top one. */
  layer: Atom.Writable<LayerId | undefined>;
  /** The selected control point of a selected spline, if any. */
  point: Atom.Writable<ControlPointRef | undefined>;
  tool: Atom.Writable<Tool>;
  /** The path of a link a port drag creates under the select tool: orthogonal until a link tool is picked, then the last one. */
  linkPath: Atom.Writable<LinkPath>;
  /** The end markers the next link drawn takes: those last set on a link (none, if they were cleared); unset until then. */
  linkEnds: Atom.Writable<LinkEnds | undefined>;
  /** The background grid drawn. */
  grid: Atom.Writable<boolean>;
  /** Grid shown and moves/resizes snapped to it. */
  snap: Atom.Writable<boolean>;
  /** Guides shown: on a lattice, its cells. */
  guides: Atom.Writable<boolean>;
  /** The axes through the origin drawn. */
  axes: Atom.Writable<boolean>;
  drag: Atom.Writable<Drag | undefined>;
  history: Atom.Writable<{ entries: HistoryEntry[]; index: number }>;
  /** The last cut or copied fragment (`clipboard.ts`). */
  clipboard: Atom.Writable<Clipboard | undefined>;
  editing: Atom.Writable<Editing | undefined>;
  /**
   * The node whose embedded content takes input (an editor in a frame), entered by clicking the node; any other
   * node's embedded content is inert, so a press anywhere on it selects and moves it.
   */
  active: Atom.Writable<NodeId | undefined>;
  /** Frames show their id, kind and geometry. */
  debug: Atom.Writable<boolean>;
  /** The time the view shows and whether it plays (ANIMATION.md §5.1): the host samples the document at it. */
  clock: Clock;
  /** The composite open in isolation, if any. */
  isolation: Atom.Writable<Isolation | undefined>;
  /**
   * The Object being edited in place, if any (ANIMATION.md §4.2): its parts are what the editor acts on and the rest
   * of the scene is drawn faded behind them. Unlike isolation this moves no camera and opens no view.
   */
  inside: Atom.Writable<Inside | undefined>;
  /** Counts the cuts navigation made rather than zooming (a long jump), so the view fades the new scene in on each. */
  cut: Atom.Writable<number>;
};

/**
 * Fresh atoms for one view. Marked keepAlive so they survive React strict-mode remounts; the owner
 * decides their lifetime.
 */
export const createCanvasAtoms = (root: ViewId): CanvasAtoms => ({
  camera: Atom.keepAlive(Atom.make<Camera>({ x: 0, y: 0, zoom: 1 })),
  path: Atom.keepAlive(Atom.make<ViewId[]>([root])),
  selection: Atom.keepAlive(Atom.make<ReadonlySet<ElementId>>(new Set<ElementId>())),
  hover: Atom.keepAlive(Atom.make<NodeId | undefined>(undefined)),
  linkHover: Atom.keepAlive(Atom.make<LinkId | undefined>(undefined)),
  layer: Atom.keepAlive(Atom.make<LayerId | undefined>(undefined)),
  point: Atom.keepAlive(Atom.make<ControlPointRef | undefined>(undefined)),
  tool: Atom.keepAlive(Atom.make<Tool>({ kind: 'select' })),
  linkPath: Atom.keepAlive(Atom.make<LinkPath>('ortho')),
  linkEnds: Atom.keepAlive(Atom.make<LinkEnds | undefined>(undefined)),
  grid: Atom.keepAlive(Atom.make<boolean>(true)),
  snap: Atom.keepAlive(Atom.make<boolean>(true)),
  guides: Atom.keepAlive(Atom.make<boolean>(true)),
  axes: Atom.keepAlive(Atom.make<boolean>(false)),
  drag: Atom.keepAlive(Atom.make<Drag | undefined>(undefined)),
  history: Atom.keepAlive(Atom.make<{ entries: HistoryEntry[]; index: number }>({ entries: [], index: -1 })),
  clipboard: Atom.keepAlive(Atom.make<Clipboard | undefined>(undefined)),
  editing: Atom.keepAlive(Atom.make<Editing | undefined>(undefined)),
  active: Atom.keepAlive(Atom.make<NodeId | undefined>(undefined)),
  debug: Atom.keepAlive(Atom.make<boolean>(false)),
  clock: createClock(),
  isolation: Atom.keepAlive(Atom.make<Isolation | undefined>(undefined)),
  inside: Atom.keepAlive(Atom.make<Inside | undefined>(undefined)),
  cut: Atom.keepAlive(Atom.make<number>(0)),
});
