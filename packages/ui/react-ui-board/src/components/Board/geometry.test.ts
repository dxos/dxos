//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  type Point,
  type Scroll,
  anchoredScroll,
  boardExtent,
  boardOrigin,
  boardPad,
  cellRect,
  columnRange,
  gridBounds,
  nextCellScroll,
  revealScroll,
  rowRange,
  viewportCenterAnchor,
} from './geometry.ts';
import { setTrackSize, uniformTracks } from './tracks.ts';

const viewport = { width: 1000, height: 800 };
const board = { width: 3000, height: 2400 };

describe('boardPad', () => {
  test('overscroll pads by half the viewport', ({ expect }) => {
    expect(boardPad({ viewport, board, zoom: 1, overscroll: true })).toEqual({ x: 500, y: 400 });
  });

  test('overflowing board gets no pad', ({ expect }) => {
    // At zoom 1 the 3000px board overflows the 1000px viewport.
    expect(boardPad({ viewport, board, zoom: 1, overscroll: false })).toEqual({ x: 0, y: 0 });
  });

  test('a board smaller than the viewport is centred by the pad', ({ expect }) => {
    // At zoom 0.25 the board is 750×600, smaller than 1000×800.
    expect(boardPad({ viewport, board, zoom: 0.25, overscroll: false })).toEqual({ x: 125, y: 100 });
  });

  test('overscroll pads only the axis that scrolls', ({ expect }) => {
    const small = { width: 600, height: 2400 };
    expect(boardPad({ viewport, board: small, zoom: 1, overscroll: true, scroll: 'y' })).toEqual({ x: 200, y: 400 });
  });
});

describe('anchor round-trip', () => {
  test('anchoredScroll and viewportCenterAnchor are inverses', ({ expect }) => {
    const zoom = 0.5;
    const pad = boardPad({ viewport, board, zoom, overscroll: false });
    const anchor = { x: 1234, y: 567 };
    const scroll = anchoredScroll({ anchor, viewport, pad, zoom });
    expect(viewportCenterAnchor({ scroll, viewport, pad, zoom })).toEqual(anchor);
  });
});

describe('zoom keeps the anchor centred', () => {
  test('zooming out holds the board centre', ({ expect }) => {
    // Centred on the board centre (1500, 1200) at zoom 1 (overflowing, pad 0).
    const scroll = { left: 1500 - viewport.width / 2, top: 1200 - viewport.height / 2 };
    const { anchor, centredAfter } = zoomAnchor(1, 0.5, scroll);
    expect(anchor).toEqual({ x: 1500, y: 1200 });
    expect(centredAfter).toEqual(anchor);
  });

  test('zooming out holds an off-centre point', ({ expect }) => {
    const { anchor, centredAfter } = zoomAnchor(1, 0.5, { left: 400, top: 300 });
    expect(centredAfter).toEqual(anchor);
  });

  test('zooming across the overflow→fit boundary holds the anchor', ({ expect }) => {
    // 0.5 overflows (1500>1000), 0.25 fits (750<1000) — the pad changes from 0 to 125.
    const { anchor, centredAfter } = zoomAnchor(0.5, 0.25, { left: 700, top: 500 });
    expect(centredAfter).toEqual(anchor);
  });

  test('a fitting board centres — the ideal offset goes negative and the pad recentres', ({ expect }) => {
    // The point held at 0.5 (content 1000) can't be centred once the 0.25 board (750px) fits the 1000px
    // viewport: anchoredScroll returns a negative offset (below), which the browser clamps to 0, and the
    // pad margin then centres the board. This is the intended clamped fallback.
    const { next } = zoomAnchor(0.5, 0.25, { left: 0, top: 0 });
    expect(next.left).toBeLessThan(0);
    expect(boardPad({ viewport, board, zoom: 0.25, overscroll: false })).toEqual({ x: 125, y: 100 });
  });
});

// Recover the anchor from the pre-zoom scroll, then compute the post-zoom scroll and the point it
// re-centres (helpers live below the suites so tests read top-down).
const zoomAnchor = (from: number, to: number, scroll: Scroll): { anchor: Point; next: Scroll; centredAfter: Point } => {
  const padFrom = boardPad({ viewport, board, zoom: from, overscroll: false });
  const anchor = viewportCenterAnchor({ scroll, viewport, pad: padFrom, zoom: from });
  const padTo = boardPad({ viewport, board, zoom: to, overscroll: false });
  const next = anchoredScroll({ anchor, viewport, pad: padTo, zoom: to });
  const centredAfter = viewportCenterAnchor({ scroll: next, viewport, pad: padTo, zoom: to });
  return { anchor, next, centredAfter };
};

describe('uniform tracks', () => {
  // The formulas used before tracks could differ in size; uniform tracks must reproduce them exactly.
  const cell = { width: 120, height: 80 };
  const gap = 16;
  const tracks = uniformTracks(cell);

  test('cellRect matches the uniform formula', ({ expect }) => {
    for (const margin of [0, 1]) {
      for (const { x, y, w, h } of [
        { x: 0, y: 0, w: 1, h: 1 },
        { x: 3, y: 2, w: 2, h: 3 },
      ]) {
        expect(cellRect({ x, y, w, h }, tracks, gap, margin)).toEqual({
          left: margin * (cell.width + gap) + gap + x * (cell.width + gap),
          top: margin * (cell.height + gap) + gap + y * (cell.height + gap),
          width: w * cell.width + (w - 1) * gap,
          height: h * cell.height + (h - 1) * gap,
        });
      }
    }
  });

  test('gridBounds matches the uniform formula', ({ expect }) => {
    expect(gridBounds(7, 5, tracks, gap, 1)).toEqual({
      width: (7 + 2) * (cell.width + gap) + gap,
      height: (5 + 2) * (cell.height + gap) + gap,
    });
  });
});

describe('rendered ranges', () => {
  const layout = { items: { a: { x: 0, y: 0, w: 2, h: 2 }, b: { x: -3, y: 4 } } };

  test('by default an axis starts at 0 and keeps spare tracks only at the end', ({ expect }) => {
    const content = { items: { a: { x: 1, y: 1, w: 2, h: 2 } } };
    expect(columnRange(content)).toEqual({ start: 0, end: 5 });
    expect(rowRange(content)).toEqual({ start: 0, end: 6 });
  });

  test('growing in both directions keeps spare tracks at each edge', ({ expect }) => {
    expect(columnRange(layout, { growth: 'both' })).toEqual({ start: -5, end: 4 });
    expect(rowRange(layout, { growth: 'both' })).toEqual({ start: -3, end: 8 });
    expect(rowRange(layout, { growth: 'both', mode: 'pack' })).toEqual({ start: 0, end: 8 });
  });

  test('a bound stops the spare tracks at both ends; content past it still shows', ({ expect }) => {
    expect(columnRange(layout, { growth: 'both', bounds: { columns: 7 } })).toEqual({ start: 0, end: 7 });
    expect(rowRange(layout, { growth: 'both', bounds: { rows: 3 } })).toEqual({ start: 0, end: 5 });
    expect(rowRange(layout, { growth: 'both', bounds: { maxRows: 6 } })).toEqual({ start: 0, end: 6 });
  });

  test('an empty board shows only the spare tracks', ({ expect }) => {
    expect(columnRange({ items: {} }, { growth: 'both' })).toEqual({ start: -2, end: 2 });
  });
});

describe('boardExtent', () => {
  const tracks = uniformTracks({ width: 100, height: 50 });
  const gap = 10;

  test('without negative indices it is gridBounds with no lead', ({ expect }) => {
    expect(boardExtent({ start: 0, end: 4 }, { start: 0, end: 3 }, tracks, gap, 1)).toEqual({
      ...gridBounds(4, 3, tracks, gap, 1),
      lead: { x: 0, y: 0 },
    });
  });

  test('the first rendered cell sits one gap inside the board edge', ({ expect }) => {
    const wide = { ...tracks, cols: setTrackSize(tracks.cols, -1, 300) };
    const extent = boardExtent({ start: -2, end: 4 }, { start: -1, end: 3 }, wide, gap);
    expect(extent.lead).toEqual({ x: 110 + 310, y: 60 });
    const first = cellRect({ x: -2, y: -1, w: 1, h: 1 }, wide, gap);
    expect({ x: first.left + extent.lead.x, y: first.top + extent.lead.y }).toEqual({ x: gap, y: gap });
  });

  test('boardOrigin adds the scaled lead to the pad', ({ expect }) => {
    const extent = { ...board, lead: { x: 200, y: 100 } };
    expect(boardOrigin({ viewport, board: extent, zoom: 0.25, overscroll: false })).toEqual({ x: 175, y: 125 });
  });
});

describe('nextCellScroll', () => {
  // Cells are 400 wide and 300 high with a gap of 20, so column `n` spans 20 + 420n to 420 + 420n.
  const options = {
    position: { x: 0, y: 0 },
    columns: { start: -2, end: 5 },
    rows: { start: 0, end: 3 },
    tracks: uniformTracks({ width: 400, height: 300 }),
    gap: 20,
    viewport,
    pad: { x: 840, y: 0 },
    zoom: 1,
  };
  const right = { x: 1, y: 0 };
  const left = { x: -1, y: 0 };

  test('each step brings one more cell into view, up to the last', ({ expect }) => {
    const seen: number[] = [];
    let scroll: Scroll | undefined = { left: 840, top: 0 };
    while ((scroll = nextCellScroll({ ...options, step: right, scroll }))) {
      seen.push(scroll.left);
      expect(scroll.top).toBe(0);
    }
    // Column 1 is in view from the start, so the steps show columns 2, 3 and 4.
    const farEdge = (column: number) => 840 + 420 + 420 * column;
    expect(seen).toEqual([2, 3, 4].map((column) => farEdge(column) + 20 - viewport.width));
  });

  test('goes back to the first cell, at negative indices', ({ expect }) => {
    expect(nextCellScroll({ ...options, step: left, scroll: { left: 840, top: 0 } })).toEqual({ left: 420, top: 0 });
    expect(nextCellScroll({ ...options, step: left, scroll: { left: 420, top: 0 } })).toEqual({ left: 0, top: 0 });
    expect(nextCellScroll({ ...options, step: left, scroll: { left: 0, top: 0 } })).toBeUndefined();
  });

  test('starts past the tile, not at the edge of the view', ({ expect }) => {
    // The view is far to the left of a tile that spans columns 2 and 3; the next cell is column 4.
    const scroll = { left: 0, top: 50 };
    expect(nextCellScroll({ ...options, position: { x: 2, y: 0, w: 2 }, step: right, scroll })).toEqual({
      left: 840 + 420 + 420 * 4 + 20 - viewport.width,
      top: 50,
    });
  });
});

describe('revealScroll', () => {
  const pad = { x: 100, y: 50 };
  const options = { viewport, pad, zoom: 1, inset: 10 };

  test('a rect already in view does not scroll', ({ expect }) => {
    const rect = { left: 300, top: 300, width: 200, height: 200 };
    expect(revealScroll({ ...options, rect, scroll: { left: 50, top: 60 } })).toEqual({ left: 50, top: 60 });
  });

  test('scrolls each axis the least distance that shows the rect', ({ expect }) => {
    // Past the right edge, and above the top edge.
    const rect = { left: 1500, top: 100, width: 200, height: 200 };
    expect(revealScroll({ ...options, rect, scroll: { left: 0, top: 400 } })).toEqual({
      left: 100 + 1500 + 200 + 10 - viewport.width,
      top: 50 + 100 - 10,
    });
  });

  test('a rect larger than the viewport stays put while it fills it', ({ expect }) => {
    const rect = { left: 0, top: 0, width: 3000, height: 100 };
    expect(revealScroll({ ...options, rect, scroll: { left: 700, top: 0 } }).left).toBe(700);
  });

  test('scales the rect by the zoom', ({ expect }) => {
    const rect = { left: 4000, top: 0, width: 400, height: 100 };
    expect(revealScroll({ ...options, zoom: 0.5, rect, scroll: { left: 0, top: 0 } }).left).toBe(
      100 + 2000 + 200 + 10 - viewport.width,
    );
  });
});
