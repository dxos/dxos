//
// Copyright 2026 DXOS.org
//

import { type GridPosition, type Layout, type ResolveOptions, getLimits } from './engine.ts';
import { type Tracks, spanSize, trackOffset } from './tracks.ts';

export type Rect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** Cell size in px (or any consistent unit, matching whatever unit `gap` is expressed in). */
export type GridCellSize = { width: number; height: number };

/**
 * Pixel rect for a grid cell/item given its integer cell coordinates and the board's track sizes, measured
 * from cell (0,0): cells with negative coordinates have negative offsets (see {@link boardExtent}), so a
 * board growing left or up moves no tile. A leading `gap`
 * is included before the first cell so the gutter is symmetric on all four edges (matching the trailing
 * `gap` in {@link gridBounds}); without it the grid hugs the top-left but has a margin bottom-right.
 */
export const cellRect = (
  { x, y, w, h }: { x: number; y: number; w: number; h: number },
  tracks: Tracks,
  gap: number,
  // Perimeter breathing room around the grid, in default-track units (a track = its size + one gap).
  // Offsets every cell so the grid isn't flush to the board edges; 0 leaves the grid flush.
  margin = 0,
): Rect => ({
  left: margin * (tracks.cols.size + gap) + gap + trackOffset(tracks.cols, x, gap),
  top: margin * (tracks.rows.size + gap) + gap + trackOffset(tracks.rows, y, gap),
  width: spanSize(tracks.cols, x, w, gap),
  height: spanSize(tracks.rows, y, h, gap),
});

/**
 * Overall pixel size of a grid with the given column/row count, plus `margin` default tracks of perimeter
 * breathing room on each side (see {@link cellRect}).
 */
export const gridBounds = (
  columns: number,
  rows: number,
  tracks: Tracks,
  gap: number,
  margin = 0,
): { width: number; height: number } => ({
  width: 2 * margin * (tracks.cols.size + gap) + trackOffset(tracks.cols, columns, gap) + gap,
  height: 2 * margin * (tracks.rows.size + gap) + trackOffset(tracks.rows, rows, gap) + gap,
});

type Size = { width: number; height: number };
export type Point = { x: number; y: number };
export type Scroll = { left: number; top: number };

/** Axes along which the viewport scrolls. */
export type ScrollAxis = 'x' | 'y' | 'both';

type BoardPadOptions = {
  viewport: Size;
  board: Size;
  zoom: number;
  overscroll: boolean;
  /** Overscroll pads only an axis that scrolls; the padding of a locked axis could never be scrolled away. */
  scroll?: ScrollAxis;
};

/**
 * The board's top-left offset (px) within the scroll content. Under overscroll it is half the
 * viewport (so any cell can reach the centre); otherwise it is the margin that centres a board
 * smaller than the viewport, and 0 once the scaled board overflows.
 */
export const boardPad = ({ viewport, board, zoom, overscroll, scroll = 'both' }: BoardPadOptions): Point => ({
  x: overscroll && scroll !== 'y' ? viewport.width / 2 : Math.max(0, (viewport.width - board.width * zoom) / 2),
  y: overscroll && scroll !== 'x' ? viewport.height / 2 : Math.max(0, (viewport.height - board.height * zoom) / 2),
});

/**
 * Offset (px) of cell (0,0)'s corner of the board within the scroll content: the pad plus the scaled extent
 * before it. Board.Viewport applies this as the board's margin, and the scroll/zoom math below assumes a
 * content point maps to `pad + point * zoom` with this as `pad`, so all must use this single definition.
 */
export const boardOrigin = ({ board, ...options }: BoardPadOptions & { board: BoardExtent }): Point => {
  const pad = boardPad({ board, ...options });
  return { x: pad.x + board.lead.x * options.zoom, y: pad.y + board.lead.y * options.zoom };
};

/** The unscaled content point currently at the viewport centre (inverse of {@link anchoredScroll}). */
export const viewportCenterAnchor = ({
  scroll,
  viewport,
  pad,
  zoom,
}: {
  scroll: Scroll;
  viewport: Size;
  pad: Point;
  zoom: number;
}): Point => ({
  x: (scroll.left + viewport.width / 2 - pad.x) / zoom,
  y: (scroll.top + viewport.height / 2 - pad.y) / zoom,
});

/**
 * Scroll offset that places the unscaled content point `anchor` at the viewport centre. The result
 * may fall outside the scroll range (e.g. negative once the scaled board fits the viewport and an
 * off-centre anchor can no longer be scrolled to the middle); the browser clamps it and the `pad`
 * margin then centres the fitting board — the intended fallback.
 */
export const anchoredScroll = ({
  anchor,
  viewport,
  pad,
  zoom,
}: {
  anchor: Point;
  viewport: Size;
  pad: Point;
  zoom: number;
}): Scroll => ({
  left: pad.x + anchor.x * zoom - viewport.width / 2,
  top: pad.y + anchor.y * zoom - viewport.height / 2,
});

/**
 * Scroll offset nearest to `current` that shows an unscaled content rect in full, or as much of it as fits, with
 * `inset` px to spare; `current` itself when it already does.
 */
export const revealScroll = ({
  rect,
  scroll,
  viewport,
  pad,
  zoom,
  inset = 0,
}: {
  rect: Rect;
  scroll: Scroll;
  viewport: Size;
  pad: Point;
  zoom: number;
  inset?: number;
}): Scroll => {
  const reveal = (current: number, start: number, extent: number, available: number) => {
    // The offsets that align the rect's start and its end with the viewport's; every offset between them shows it.
    const alignStart = start - inset;
    const alignEnd = start + extent + inset - available;
    return Math.min(Math.max(current, Math.min(alignStart, alignEnd)), Math.max(alignStart, alignEnd));
  };
  return {
    left: reveal(scroll.left, pad.x + rect.left * zoom, rect.width * zoom, viewport.width),
    top: reveal(scroll.top, pad.y + rect.top * zoom, rect.height * zoom, viewport.height),
  };
};

/**
 * Scroll offset that brings the next cell past the tile at `position` fully into view, where `step` is one cell in the
 * direction of travel: the first whose far edge is out of view. Undefined once the last rendered cell is in view.
 */
export const nextCellScroll = ({
  position,
  step,
  columns,
  rows,
  tracks,
  gap,
  margin = 0,
  scroll,
  viewport,
  pad,
  zoom,
}: {
  position: GridPosition;
  step: Point;
  columns: TrackRange;
  rows: TrackRange;
  tracks: Tracks;
  gap: number;
  margin?: number;
  scroll: Scroll;
  viewport: Size;
  pad: Point;
  zoom: number;
}): Scroll | undefined => {
  const horizontal = step.x !== 0;
  const forward = step.x + step.y > 0;
  const { x, y, w = 1, h = 1 } = position;
  const range = horizontal ? columns : rows;
  const tile = horizontal ? { start: x, end: x + w } : { start: y, end: y + h };
  const current = horizontal ? scroll.left : scroll.top;

  for (
    let index = forward ? tile.end : tile.start - 1;
    index >= range.start && index < range.end;
    index += forward ? 1 : -1
  ) {
    const rect = cellRect({ x: horizontal ? index : x, y: horizontal ? y : index, w: 1, h: 1 }, tracks, gap, margin);
    const start = (horizontal ? pad.x : pad.y) + (horizontal ? rect.left : rect.top) * zoom;
    const size = (horizontal ? rect.width : rect.height) * zoom;
    const target = forward ? start + size + gap - (horizontal ? viewport.width : viewport.height) : start - gap;
    // A pixel of tolerance, since browsers round scroll offsets.
    if (forward ? target > current + 1 : target < current - 1) {
      return horizontal ? { left: target, top: scroll.top } : { left: scroll.left, top: target };
    }
  }
  return undefined;
};

/** Half-open range of track indices rendered on one axis. */
export type TrackRange = { start: number; end: number };

/** Overall pixel size of the rendered board, and how much of it lies before cell (0,0). */
export type BoardExtent = { width: number; height: number; lead: Point };

/** Extent of the board for the rendered ranges; without negative indices `lead` is 0 and this is {@link gridBounds}. */
export const boardExtent = (
  columns: TrackRange,
  rows: TrackRange,
  tracks: Tracks,
  gap: number,
  margin = 0,
): BoardExtent => {
  const { width, height } = gridBounds(columns.end, rows.end, tracks, gap, margin);
  // `0 -` rather than unary minus, which would turn an offset of 0 into -0.
  const lead = {
    x: 0 - trackOffset(tracks.cols, columns.start, gap),
    y: 0 - trackOffset(tracks.rows, rows.start, gap),
  };
  return { width: width + lead.x, height: height + lead.y, lead };
};

/** Spare columns/rows kept beyond the content at each growing edge, so there is room to drag or add there. */
const SPARE_COLUMNS = 2;
const SPARE_ROWS = 3;

/**
 * Columns to render: at least `bounds.columns`, or without that bound the occupied columns plus spare ones at
 * each growing edge. Always includes the content and cell 0.
 */
export const columnRange = (layout: Layout, options: ResolveOptions = {}): TrackRange =>
  trackRange(
    Object.values(layout.items).map(({ x, w = 1 }) => ({ start: x, end: x + w })),
    { bound: options.bounds?.columns, spare: SPARE_COLUMNS, signed: getLimits(options).minX < 0 },
  );

/** Rows to render, as {@link columnRange}; both `maxRows` and the soft minimum `rows` stop the spare rows. */
export const rowRange = (layout: Layout, options: ResolveOptions = {}): TrackRange =>
  trackRange(
    Object.values(layout.items).map(({ y, h = 1 }) => ({ start: y, end: y + h })),
    { bound: options.bounds?.maxRows ?? options.bounds?.rows, spare: SPARE_ROWS, signed: getLimits(options).minY < 0 },
  );

const trackRange = (
  spans: TrackRange[],
  { bound, spare, signed }: { bound?: number; spare: number; signed: boolean },
): TrackRange => {
  const end = Math.max(0, ...spans.map((span) => span.end));
  return {
    start: signed ? Math.min(0, ...spans.map((span) => span.start)) - spare : 0,
    end: bound === undefined ? end + spare : Math.max(end, bound),
  };
};
