//
// Copyright 2026 DXOS.org
//

import { type MutableRefObject } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';

import {
  type Bounds,
  type GridConstraints,
  type GridMode,
  type GridPosition,
  type Growth,
  type Layout,
} from './engine.ts';
import { type BoardExtent, type ScrollAxis, type TrackRange } from './geometry.ts';
import { type Tracks } from './tracks.ts';

// Kept out of `Board.tsx`: react-refresh only fast-refreshes a module whose exports are all
// components, so a context and its hook exported beside them force a full page reload on every edit.

export type BoardContextValue = {
  readonly: boolean;
  layout: Layout;
  mode: GridMode;
  /** What is selected, or undefined when tiles only take focus. */
  selection?: Hooks.SelectionModel;
  /** Keys move between, select, move, resize and delete tiles (see `keys.ts`). */
  keyboard: boolean;
  /** Scale factor in (0, 1]: 1 is actual size (draggable); below 1 is an overview (drag/resize off). */
  zoom: number;
  /** Smallest zoom the controls will step down to. */
  minZoom: number;
  /** Step the zoom in/out by `zoomStep`, clamped to [minZoom, 1]. */
  zoomIn: () => void;
  zoomOut: () => void;
  /** Track sizes and gap in px (converted from the `tracks`/`cellSize`/`gap` props, which are in rem). */
  tracks: Tracks;
  /** Committed track sizes in rem (the `tracks` prop or uniform `cellSize`), excluding a guide drag in progress. */
  tracksRem: Tracks;
  /** True while the user changes track sizes; tiles then follow the guide instead of animating. */
  tracksMoving: boolean;
  /** Pixels per rem. */
  remInPx: number;
  gap: number;
  /** Perimeter breathing room around the grid, in cell units (see the `margin` prop). */
  margin: number;
  /** Board extent in cells, as given to the Root. */
  bounds?: Bounds;
  /** Columns/rows to render (the backdrop shows at least these; they grow with content, and may start below 0). */
  columns: TrackRange;
  rows: TrackRange;
  /** Pixel size of the rendered columns and rows. */
  extent: BoardExtent;
  /** Axes along which the viewport scrolls. */
  scroll: ScrollAxis;
  /** Where an unbounded axis grows. */
  growth: Growth;
  /** When true, backdrop cells render their `x,y` coordinate (debugging aid). */
  debug: boolean;
  /** When true, the board is padded by half the viewport so any cell can be scrolled to the centre. */
  overscroll: boolean;
  /** Where the viewport starts: centred on the board, or at its top-left corner. */
  initialScroll: InitialScroll;
  /** Scroll viewport size in px (0 until measured); used to centre a board smaller than the viewport. */
  viewportSize: { width: number; height: number };
  containerId: string;
  /** During an active drag, the layout the board would settle into — tiles animate to these
   * positions and spring back to `layout` when the drag ends without a drop. Undefined when idle. */
  previewLayout?: Layout;
  /** True while a tile or a guide is being resized (a pointer drag, not a Dnd drag); gates the resize auto-scroll. */
  resizing: boolean;
  /** The layout of the tiles that the host renders now; it may place items that it does not, which no key acts on. */
  getRenderedLayout: () => Layout;
  /** The tile that has focus, itself or in its content, or had it when it was removed. */
  focusedTileRef: MutableRefObject<string | undefined>;
  /** Scroll viewport element; set by `Board.Container`, used by the controller to center. */
  viewportRef: MutableRefObject<HTMLDivElement | null>;
  /** Anchor captured before an incremental zoom (consumed by the zoom-anchor animation). */
  pendingAnchor: MutableRefObject<{ x: number; y: number } | null>;
  /** True while a zoom animation is in flight; the animation clears it when it settles. */
  zooming: MutableRefObject<boolean>;
  /** Scroll the viewport to center the board, or a specific cell when its id is given. `smooth`
   * defaults to true; pass false to jump instantly (used for the flicker-free mount centering). */
  center: (cell?: string, smooth?: boolean) => void;
  /** Scroll the viewport instantly (px), ending any scroll animation; an axis that does not scroll is left alone. */
  scrollTo: (left: number, top: number) => void;
  /** Scroll the least distance that shows the tile at `position`. */
  reveal: (position: GridPosition) => void;
  /** Scroll on to the next cell past the tile at `position`, where `step` is one cell in the direction of travel. */
  revealNextCell: (position: GridPosition, step: { x: number; y: number }) => void;
  onAdd?: (position: GridPosition) => void;
  onDelete?: (id: string) => void;
  /**
   * Ask the host to delete the selected tiles, or `id` when none is selected. Those it removes leave the selection.
   */
  onDeleteSelected?: (id: string) => void;
  /** Move a tile to a cell through the resolver; returns its new place, if the resolver changed it. */
  onMove: (id: string, to: { x: number; y: number }, constraints?: GridConstraints) => GridPosition | undefined;
  /** Resize a tile through the resolver; returns its new place, if the resolver changed it. */
  onResize: (id: string, size: { w: number; h: number }, constraints?: GridConstraints) => GridPosition | undefined;
  /** Report an in-progress resize (snapped cells) so the engine runs live and other tiles move;
   * pass null on drop/cancel. */
  onResizePreview: (id: string, size: { w: number; h: number } | null) => void;
  /** Commit new track sizes (rem); undefined when the board is readonly or the host does not handle them. */
  onTracksChange?: (tracks: Tracks) => void;
  /** Lay out track sizes (rem) during a guide drag without committing them; pass null on release/cancel. */
  onTracksPreview: (tracks: Tracks | null) => void;
};

export const [BoardContextProvider, useBoardContext] = Hooks.createContext<BoardContextValue>('BoardContext');

/** Where a board's viewport starts on mount. */
export type InitialScroll = 'center' | 'start';

/** Marks a tile's element; the value is the item's id. */
export const TILE_ATTRIBUTE = 'data-dx-board-tile';

/** Marks a board's viewport, which holds its tiles. */
export const VIEWPORT_ATTRIBUTE = 'data-dx-board-viewport';

/** Marks a tile's content on a board with `keyboard`. */
export const CONTENT_ATTRIBUTE = 'data-dx-board-content';

export type BoardTileContextValue = {
  /**
   * Whether the tile's content has the pointer, the wheel and the keys: always, but on a board with `keyboard` only once
   * it is entered. A surface can draw itself without its controls until then.
   */
  active: boolean;
};

/** The tile a surface is in; content outside a board, or in a drag preview, is not active. */
export const [BoardTileContextProvider, useBoardTile] = Hooks.createContext<BoardTileContextValue>('BoardTileContext', {
  active: false,
});
