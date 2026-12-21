//
// Copyright 2026 DXOS.org
//

import { dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import React, {
  type ComponentPropsWithoutRef,
  type FocusEvent,
  type MouseEvent,
  type PropsWithChildren,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { invariant } from '@dxos/invariant';
import { getCurrentItem, useFocusGroup } from '@dxos/react-focus';
import {
  type DndContainerHandler,
  type DndPlaceholderData,
  getSourceData,
  useContainerId,
  useDndRootContext,
} from '@dxos/react-ui-dnd';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Util from '@dxos/react-ui/Util';
import { cardDefaultInlineSize, mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { BoardCell, type BoardCellProps } from './BoardCell.tsx';
import {
  BoardContextProvider,
  CONTENT_ATTRIBUTE,
  type InitialScroll,
  TILE_ATTRIBUTE,
  VIEWPORT_ATTRIBUTE,
  useBoardContext,
} from './BoardContext.ts';
import { BoardGuides, type BoardGuidesProps } from './BoardGuides.tsx';
import {
  type Bounds,
  type DropResolver,
  type GridConstraints,
  type GridMode,
  type GridPosition,
  type Growth,
  type Layout,
  isSamePosition,
  nextTile,
  pushToFit,
} from './engine.ts';
import {
  type GridCellSize,
  type Point,
  type Rect,
  type Scroll,
  type ScrollAxis,
  type TrackRange,
  anchoredScroll,
  boardExtent,
  boardOrigin,
  boardPad,
  cellRect,
  columnRange,
  nextCellScroll,
  revealScroll,
  rowRange,
  viewportCenterAnchor,
} from './geometry.ts';
import { arrowStep, isBoardKey } from './keys.ts';
import { type Tracks, scaleTracks, trackOffset, uniformTracks } from './tracks.ts';

/** Duration (ms) of the zoom-anchor and recenter scroll animations. */
const ANIMATION_DURATION = 200;

// TODO(burdon): Zoom/overview + toolbar (port from the previous Board — deferred).
// TODO(burdon): Pluggable coordinate origin (top-left vs centre) as a projection — deferred.

//
// Context
//

/**
 * Imperative handle exposed by `Board.Root` via ref.
 */
export type BoardController = {
  /** Scroll the viewport to center the board, or a specific cell when its id is given. */
  center: (cell?: string) => void;
};

//
// Root
// NOTE: Headless (renders no DOM); registers a single Dnd container handler for the whole board.
//

const BOARD_ROOT_NAME = 'Board.Root';

type BoardRootProps = PropsWithChildren<{
  layout: Layout;
  mode?: GridMode;
  /**
   * Board extent in cells: `columns` bounds the horizontal axis (clamp + right-push fallback);
   * `rows` is a minimum (the backdrop shows at least this, and the board grows past it); `maxRows` bounds
   * the vertical axis. Omit `columns` for a board whose width is derived from its content.
   */
  bounds?: Bounds;
  /**
   * Axes along which the viewport scrolls (default `both`). An axis that does not scroll must be bounded:
   * `y` requires `bounds.columns`, `x` requires `bounds.maxRows`.
   */
  scroll?: ScrollAxis;
  /**
   * Where an unbounded axis grows: `end` (default) right/down only; `both` also left/up, storing negative
   * coordinates for tiles placed there. Rows do not grow up in `pack` mode.
   */
  growth?: Growth;
  /**
   * Strategy applied when a tile is dropped or resized. Returns the resulting layout, or `null` to
   * reject (the tile springs back). Defaults to {@link pushToFit} (push occupants out of the way).
   */
  resolver?: DropResolver;
  /** Zoom scale in (0, 1] (controlled): 1 is actual size; below 1 is an overview (drag/resize off). */
  zoom?: number;
  /** Called by the zoom controls (`Board.Zoom`) with the next clamped scale. */
  onZoomChange?: (zoom: number) => void;
  /** Smallest scale the zoom controls step down to (default 0.25). */
  minZoom?: number;
  /** Zoom in/out step (default 0.25). */
  zoomStep?: number;
  /**
   * Makes tiles selectable, from `Hooks.useSelectionModel`: a click selects a tile alone, Cmd/Ctrl-click toggles it and
   * Shift-click adds it. Without it a tile only takes focus.
   */
  selection?: Hooks.SelectionModel;
  /**
   * Makes the board one Tab stop whose tiles the arrow keys move between (default false); with no tile ahead, they
   * scroll on by a cell. A click focuses a tile and scrolls it into view. Moving focus does not select: Space toggles
   * the focused tile, Shift+Arrow extends the selection, Cmd/Ctrl+A selects all and Escape clears it.
   * A tile's content is inert, so the wheel over it scrolls the board, until Enter or a double-click goes into it;
   * Escape or a click elsewhere comes back out. Alt+Arrow moves the tile by a cell, Alt+Shift+Arrow
   * resizes it, and Delete or Backspace calls `onDelete`.
   */
  keyboard?: boolean;
  /** Default cell size in rem; ignored when `tracks` is given. */
  cellSize?: GridCellSize;
  /** Column and row track sizes in rem, for a board whose tracks differ in size. Defaults to uniform `cellSize`. */
  tracks?: Tracks;
  /** Called with the next track sizes (rem) when a guide is dragged or nudged; `Board.Guides` renders only when set. */
  onTracksChange?: (tracks: Tracks) => void;
  /** Gap between cells in rem. */
  gap?: number;
  /** Perimeter breathing room around the grid, in cell units, so tiles aren't flush to the board
   * edges (0 = none). Part of the scaled board, so it zooms with the content. */
  margin?: number;
  /** Render each backdrop cell's `x,y` coordinate (debugging aid). Off by default. */
  debug?: boolean;
  /**
   * Pads the scrollable area by half the viewport on each side so any cell — including the corners —
   * can be scrolled to the centre of the viewport. Off by default.
   */
  overscroll?: boolean;
  /**
   * Where the viewport starts: `center` (default) centres the board, as for a canvas; `start` keeps its
   * top-left corner in view, as for a page of tiles read from the top.
   */
  initialScroll?: InitialScroll;
  /**
   * Milliseconds the drag must dwell on a target cell before the resolver runs against it. While
   * sweeping across cells faster than this, the other tiles stay put — so a tile can be dragged
   * over/past existing ones and only displaces them once the drag settles. 0 = immediate.
   */
  settleDelay?: number;
  readonly?: boolean;
  onChange?: (layout: Layout) => void;
  onAdd?: (position: GridPosition) => void;
  /**
   * Asks the host to delete a tile. It may decline or do so later, and is asked again if the user asks again meanwhile;
   * a host that acts later must check that the id is still of the same tile.
   */
  onDelete?: (id: string) => void;
}>;

// Default to a compact cell (~half a default card) so a board fits more tiles on screen; consumers
// can pass a larger `cellSize` for a card-sized board.
const defaultCellSize: GridCellSize = {
  width: cardDefaultInlineSize,
  height: cardDefaultInlineSize,
};

const defaultGap = 1;

const BoardRoot = forwardRef<BoardController, BoardRootProps>(
  (
    {
      children,
      layout,
      mode = 'pack',
      bounds,
      scroll = 'both',
      growth = 'end',
      resolver = pushToFit,
      zoom = 1,
      onZoomChange,
      minZoom = 0.25,
      zoomStep = 0.25,
      selection,
      keyboard = false,
      cellSize = defaultCellSize,
      tracks,
      onTracksChange,
      gap = defaultGap,
      margin = 0,
      debug = false,
      overscroll = false,
      initialScroll = 'center',
      settleDelay = 500,
      readonly,
      onChange,
      onAdd,
      onDelete,
    },
    forwardedRef,
  ) => {
    invariant(scroll !== 'y' || bounds?.columns !== undefined, "scroll 'y' requires bounds.columns");
    invariant(scroll !== 'x' || bounds?.maxRows !== undefined, "scroll 'x' requires bounds.maxRows");

    const remInPx = Hooks.usePx(1);
    const tracksRem = useMemo<Tracks>(
      () => tracks ?? uniformTracks(cellSize),
      [tracks, cellSize.width, cellSize.height],
    );
    // Track sizes a guide drag would commit; laid out live until the drag ends.
    const [tracksPreview, setTracksPreview] = useState<Tracks | null>(null);
    const tracksPx = useMemo<Tracks>(
      () => scaleTracks(tracksPreview ?? tracksRem, remInPx),
      [remInPx, tracksRem, tracksPreview],
    );
    const gapPx = gap * remInPx;
    // Rendered extent = at least the bounds, growing to fit content. A BOUNDED axis gets no growth
    // spare (so a tile at the last row/column sits flush in the corner); an UNBOUNDED axis adds a few
    // spare cells past the content for room to drag/add beyond it.
    const columns = useRenderedRange(columnRange(layout, { bounds, mode, growth }), growth);
    const rows = useRenderedRange(rowRange(layout, { bounds, mode, growth }), growth);
    const extent = useMemo(
      () => boardExtent(columns, rows, tracksPx, gapPx, margin),
      [columns, rows, tracksPx, gapPx, margin],
    );
    const tracksMoving = useIsChanging(tracksPx) && !!onTracksChange;

    // Apply the resolver with the board's bounds/mode; returns the next layout or null (reject).
    const resolve = useCallback(
      (id: string, to: GridPosition, constraints?: GridConstraints): Layout | null =>
        resolver(layout, id, to, { bounds, constraints, mode, growth }),
      [resolver, layout, bounds, mode, growth],
    );

    const containerId = useContainerId('board');

    // Scroll viewport (set by Board.Container) + imperative centering, exposed via the Root ref.
    const viewportRef = useRef<HTMLDivElement | null>(null);

    // Anchor (unscaled content point at the viewport centre) captured just before an incremental zoom.
    // Captured here — before `onZoomChange` shrinks the board — because on a zoom-out commit the browser
    // clamps scrollLeft to the smaller board, so an anchor read afterwards (in the zoom effect) would be
    // taken from an already-shifted scroll and hold the wrong point. `zooming` gates re-capture: while a
    // zoom animation is in flight the live scroll is mid-transition, so a rapid second zoom must reuse
    // the in-flight anchor rather than read the (still-moving) scroll.
    const pendingAnchorRef = useRef<{ x: number; y: number } | null>(null);
    const zoomingRef = useRef(false);

    // Smooth scroll via rAF (instant per-frame assignment): the ScrollArea viewport ignores native
    // `scrollTo({ behavior: 'smooth' })`, so we animate the scroll ourselves.
    const scrollFrameRef = useRef(0);
    // Where the running animation ends, so that a second step within it counts from there and not from mid-way.
    const scrollTargetRef = useRef<Scroll | null>(null);
    const smoothScrollTo = useCallback((el: HTMLElement, left: number, top: number) => {
      cancelAnimationFrame(scrollFrameRef.current);
      scrollTargetRef.current = { left, top };
      const startLeft = el.scrollLeft;
      const startTop = el.scrollTop;
      const deltaLeft = left - startLeft;
      const deltaTop = top - startTop;
      const duration = ANIMATION_DURATION;
      let startTime: number | undefined;
      const step = (time: number) => {
        startTime ??= time;
        const t = Math.min(1, (time - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
        el.scrollLeft = startLeft + deltaLeft * eased;
        el.scrollTop = startTop + deltaTop * eased;
        if (t < 1) {
          scrollFrameRef.current = requestAnimationFrame(step);
        } else {
          scrollTargetRef.current = null;
        }
      };
      scrollFrameRef.current = requestAnimationFrame(step);
    }, []);
    const cancelSmoothScroll = useCallback(() => {
      cancelAnimationFrame(scrollFrameRef.current);
      scrollTargetRef.current = null;
    }, []);

    const scrollTo = useCallback(
      (left: number, top: number) => {
        const el = viewportRef.current;
        if (!el) {
          return;
        }
        cancelSmoothScroll();
        if (scroll !== 'y') {
          el.scrollLeft = left;
        }
        if (scroll !== 'x') {
          el.scrollTop = top;
        }
      },
      [scroll],
    );

    // Track the scroll viewport's size (always — used both for overscroll padding and for centering the
    // board when it is smaller than the viewport, see Board.Viewport / `center`).
    const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
    useEffect(() => {
      const el = viewportRef.current;
      if (!el) {
        setViewportSize({ width: 0, height: 0 });
        return;
      }
      const update = () => setViewportSize({ width: el.clientWidth, height: el.clientHeight });
      update();
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // When the board grows left or up, every tile moves by the added extent; scroll by the same amount before
    // paint so the view stays put. Only a change of range counts: resizing a track must move what follows it.
    const rendered = useRef({ columns, rows, extent });
    useLayoutEffect(() => {
      const el = viewportRef.current;
      const previous = rendered.current;
      rendered.current = { columns, rows, extent };
      if (!el || (previous.columns.start === columns.start && previous.rows.start === rows.start)) {
        return;
      }
      const viewport = { width: el.clientWidth, height: el.clientHeight };
      const padFrom = boardPad({ viewport, board: previous.extent, zoom, overscroll, scroll });
      const padTo = boardPad({ viewport, board: extent, zoom, overscroll, scroll });
      const added = (axis: keyof Tracks, from: TrackRange, to: TrackRange) =>
        trackOffset(tracksPx[axis], from.start, gapPx) - trackOffset(tracksPx[axis], to.start, gapPx);
      // An animation in flight would overwrite this with a target measured before the shift.
      cancelSmoothScroll();
      el.scrollLeft += added('cols', previous.columns, columns) * zoom + padTo.x - padFrom.x;
      el.scrollTop += added('rows', previous.rows, rows) * zoom + padTo.y - padFrom.y;
    }, [columns, rows, extent, tracksPx, gapPx, zoom, overscroll, scroll]);

    const center = useCallback(
      (cell?: string, smooth = true) => {
        const el = viewportRef.current;
        if (!el) {
          return;
        }
        // Anchor point in unscaled content coords (relative to the board box): a cell's centre, or the
        // whole board's centre.
        const position = cell ? layout.items[cell] : undefined;
        let anchorX: number;
        let anchorY: number;
        if (position) {
          const rect = cellRect(
            { x: position.x, y: position.y, w: position.w ?? 1, h: position.h ?? 1 },
            tracksPx,
            gapPx,
            margin,
          );
          anchorX = rect.left + rect.width / 2;
          anchorY = rect.top + rect.height / 2;
        } else {
          anchorX = extent.width / 2 - extent.lead.x;
          anchorY = extent.height / 2 - extent.lead.y;
        }
        // Place the anchor at the viewport centre. The board sits at `pad` and scales from its top-left
        // (transform-origin 0 0), so a content point maps to `pad + point * zoom` on screen.
        const viewport = { width: el.clientWidth, height: el.clientHeight };
        const pad = boardOrigin({ viewport, board: extent, zoom, overscroll, scroll });
        const target = anchoredScroll({ anchor: { x: anchorX, y: anchorY }, viewport, pad, zoom });
        // An axis that does not scroll stays at its start, since the user could not scroll back to it.
        const targetLeft = scroll === 'y' ? 0 : target.left;
        const targetTop = scroll === 'x' ? 0 : target.top;
        if (smooth) {
          smoothScrollTo(el, targetLeft, targetTop);
        } else {
          // Instant jump (no rAF animation) — the board must already be centered on the first paint.
          cancelSmoothScroll();
          el.scrollLeft = targetLeft;
          el.scrollTop = targetTop;
        }
      },
      [layout, tracksPx, gapPx, margin, extent, zoom, overscroll, scroll, smoothScrollTo],
    );
    useImperativeHandle(forwardedRef, () => ({ center }), [center]);

    // Capture the point currently at the viewport centre from the live (pre-zoom) scroll, so the
    // zoom-anchor animation holds it across the incremental zoom (see pendingAnchorRef).
    const captureAnchor = useCallback(() => {
      const el = viewportRef.current;
      if (!el) {
        return;
      }
      const viewport = { width: el.clientWidth, height: el.clientHeight };
      const pad = boardOrigin({ viewport, board: extent, zoom, overscroll, scroll });
      pendingAnchorRef.current = viewportCenterAnchor({
        scroll: { left: el.scrollLeft, top: el.scrollTop },
        viewport,
        pad,
        zoom,
      });
    }, [extent, zoom, overscroll, scroll]);

    // Zoom stepping (clamped to [minZoom, 1]); the scale is controlled by the consumer via onZoomChange.
    // Capture the anchor only when no zoom is in flight (a rapid second zoom reuses the in-flight anchor,
    // since the live scroll is mid-animation); mark zooming so the animation-end handler can clear it.
    const zoomIn = useCallback(() => {
      if (!zoomingRef.current) {
        captureAnchor();
      }
      zoomingRef.current = true;
      onZoomChange?.(Math.min(1, Math.round((zoom + zoomStep) * 100) / 100));
    }, [captureAnchor, onZoomChange, zoom, zoomStep]);
    const zoomOut = useCallback(() => {
      if (!zoomingRef.current) {
        captureAnchor();
      }
      zoomingRef.current = true;
      onZoomChange?.(Math.max(minZoom, Math.round((zoom - zoomStep) * 100) / 100));
    }, [captureAnchor, onZoomChange, zoom, zoomStep, minZoom]);

    const reveal = useCallback(
      (position: GridPosition) => {
        const el = viewportRef.current;
        if (!el) {
          return;
        }
        const viewport = { width: el.clientWidth, height: el.clientHeight };
        const rect = cellRect(
          { x: position.x, y: position.y, w: position.w ?? 1, h: position.h ?? 1 },
          tracksPx,
          gapPx,
          margin,
        );
        const { left, top } = revealScroll({
          rect,
          scroll: { left: el.scrollLeft, top: el.scrollTop },
          viewport,
          pad: boardOrigin({ viewport, board: extent, zoom, overscroll, scroll }),
          zoom,
          inset: gapPx,
        });
        // An axis that does not scroll stays at its start, as in `center`.
        smoothScrollTo(el, scroll === 'y' ? 0 : left, scroll === 'x' ? 0 : top);
      },
      [tracksPx, gapPx, margin, extent, zoom, overscroll, scroll, smoothScrollTo],
    );

    const revealNextCell = useCallback(
      (position: GridPosition, step: { x: number; y: number }) => {
        const el = viewportRef.current;
        if (!el || scroll === (step.x !== 0 ? 'y' : 'x')) {
          return;
        }
        const viewport = { width: el.clientWidth, height: el.clientHeight };
        const next = nextCellScroll({
          position,
          step,
          columns,
          rows,
          tracks: tracksPx,
          gap: gapPx,
          margin,
          scroll: scrollTargetRef.current ?? { left: el.scrollLeft, top: el.scrollTop },
          viewport,
          pad: boardOrigin({ viewport, board: extent, zoom, overscroll, scroll }),
          zoom,
        });
        if (next) {
          smoothScrollTo(el, next.left, next.top);
        }
      },
      [columns, rows, tracksPx, gapPx, margin, extent, zoom, overscroll, scroll, smoothScrollTo],
    );

    const getRenderedLayout = useCallback(() => {
      const viewport = viewportRef.current && findViewport(viewportRef.current);
      const tiles = viewport ? [...viewport.querySelectorAll(`[${TILE_ATTRIBUTE}]`)] : [];
      const ids = new Set(viewport ? tiles.map((tile) => getTileId(tile, viewport)) : []);
      return { ...layout, items: Object.fromEntries(Object.entries(layout.items).filter(([id]) => ids.has(id))) };
    }, [layout]);

    /** Tiles the host was asked to delete and still has. */
    const deletingRef = useRef(new Set<string>());
    const onDeleteSelected = useCallback(
      (id: string) => {
        if (!onDelete || !layout.items[id]) {
          return;
        }
        // The selection may still hold ids of tiles that are gone, or that the user cannot see.
        const { items } = getRenderedLayout();
        const chosen = [...(selection?.value ?? [])].filter((id) => items[id]);
        const ids = new Set(chosen.length > 0 ? chosen : [id]);
        for (const id of ids) {
          deletingRef.current.add(id);
          onDelete(id);
        }
      },
      [layout, selection, onDelete, getRenderedLayout],
    );

    // Follows what the host removed rather than what it was asked to, since it may decline, or remove the tiles later.
    useLayoutEffect(() => {
      const removed = new Set([...deletingRef.current].filter((id) => !layout.items[id]));
      removed.forEach((id) => deletingRef.current.delete(id));
      if (selection && [...selection.value].some((id) => removed.has(id))) {
        selection.select([...selection.value].filter((id) => !removed.has(id)));
      }
    }, [layout, selection]);

    // A tile removed with focus, by whoever, would leave it on the document, where the board's keys do nothing.
    const focusedTileRef = useRef<string>(undefined);
    const previousItemsRef = useRef(layout.items);
    useLayoutEffect(() => {
      const from = previousItemsRef.current[focusedTileRef.current ?? ''];
      previousItemsRef.current = layout.items;
      if (!keyboard || !from || layout.items[focusedTileRef.current ?? '']) {
        return;
      }
      focusedTileRef.current = undefined;
      const distance = ({ x, y }: GridPosition) => Math.hypot(x - from.x, y - from.y);
      const [nearest] = Object.entries(getRenderedLayout().items).sort(([, a], [, b]) => distance(a) - distance(b));
      if (nearest && viewportRef.current && document.activeElement === document.body) {
        const [id, position] = nearest;
        findTile(viewportRef.current, id)?.focus({ preventScroll: true });
        reveal(position);
      }
    }, [layout, keyboard, reveal, getRenderedLayout]);

    /** Apply a move or resize; returns the tile's new place, if that changed it. */
    const place = useCallback(
      (id: string, to: Partial<GridPosition>, constraints?: GridConstraints): GridPosition | undefined => {
        const current = layout.items[id];
        const next = current && resolve(id, { ...current, ...to }, constraints);
        if (!next) {
          return undefined;
        }
        onChange?.(next);
        const position = next.items[id];
        return position && !isSamePosition(position, current) ? position : undefined;
      },
      [layout, resolve, onChange],
    );
    const onMove = useCallback(
      (id: string, { x, y }: { x: number; y: number }, constraints?: GridConstraints) =>
        place(id, { x, y }, constraints),
      [place],
    );
    // Resize keeps x/y and applies the new span through the same resolver as a move.
    const onResize = useCallback(
      (id: string, { w, h }: { w: number; h: number }, constraints?: GridConstraints) =>
        place(id, { w, h }, constraints),
      [place],
    );

    // Register this board's container handler. Re-registers (by the stable `containerId` key) whenever
    // `onMove` changes so `onDrop` always closes over the current layout.
    // NOTE: `addContainer`/`removeContainer` are re-created every `Dnd.Root` render; they are
    // intentionally left out of the deps below (mirroring `Mosaic.Container`) so this effect only
    // reruns when the board's own state changes, not on every drag frame.
    const { addContainer, removeContainer, dragging } = useDndRootContext(BOARD_ROOT_NAME);

    // In-progress resize (snapped cells), reported by the resizing cell; drives a live preview.
    const [resizePreview, setResizePreview] = useState<{ id: string; w: number; h: number } | null>(null);
    const onResizePreview = useCallback((id: string, size: { w: number; h: number } | null) => {
      setResizePreview(size ? { id, ...size } : null);
    }, []);

    // The cell the drag is currently over (this board's own tile, over a placeholder), or undefined.
    const dragTarget =
      dragging && dragging.source.data.containerId === containerId && dragging.target?.data.type === 'placeholder'
        ? dragging.target.data.location
        : undefined;

    // Debounce the drag target: only adopt it as the "settled" cell after the drag has dwelt on it for
    // `settleDelay` ms. Sweeping across cells faster than that keeps the last settled cell, so the
    // other tiles don't scatter while the tile passes over them (and it can reach the far side).
    const [settledTarget, setSettledTarget] = useState<{ x: number; y: number } | undefined>(undefined);
    useEffect(() => {
      if (!dragTarget || settleDelay <= 0) {
        setSettledTarget(dragTarget);
        return;
      }
      const timer = setTimeout(() => setSettledTarget(dragTarget), settleDelay);
      return () => clearTimeout(timer);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragTarget?.x, dragTarget?.y, settleDelay]);

    // The layout the board would settle into during an in-progress move or resize, so the other tiles
    // animate out of the way (and spring back to `layout` when the gesture ends). Resize takes
    // precedence (it isn't a Dnd drag, so `dragging` is unset during it); the move uses the settled
    // (debounced) target so pushes only happen once the drag pauses on a cell.
    const previewLayout = useMemo<Layout | undefined>(() => {
      if (resizePreview) {
        const current = layout.items[resizePreview.id];
        return current
          ? (resolve(resizePreview.id, { ...current, w: resizePreview.w, h: resizePreview.h }) ?? undefined)
          : undefined;
      }
      if (dragging && dragging.source.data.containerId === containerId && settledTarget) {
        const id = dragging.source.data.id;
        const current = layout.items[id];
        return current ? (resolve(id, { ...current, x: settledTarget.x, y: settledTarget.y }) ?? undefined) : undefined;
      }
      return undefined;
    }, [resizePreview, dragging, containerId, settledTarget, layout, resolve]);

    useEffect(() => {
      const handler: DndContainerHandler = {
        id: containerId,
        canDrop: ({ source }) => source.containerId === containerId,
        onDrop: ({ source, target }) => {
          if (target?.type !== 'placeholder') {
            return;
          }
          onMove(source.id, target.location);
        },
      };
      addContainer(handler);
      return () => removeContainer(containerId);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [containerId, onMove]);

    return (
      <BoardContextProvider
        readonly={readonly ?? false}
        layout={layout}
        mode={mode}
        selection={selection}
        keyboard={keyboard}
        zoom={zoom}
        minZoom={minZoom}
        zoomIn={zoomIn}
        zoomOut={zoomOut}
        tracks={tracksPx}
        tracksRem={tracksRem}
        tracksMoving={tracksMoving}
        remInPx={remInPx}
        gap={gapPx}
        margin={margin}
        bounds={bounds}
        columns={columns}
        rows={rows}
        extent={extent}
        scroll={scroll}
        growth={growth}
        debug={debug}
        overscroll={overscroll}
        initialScroll={initialScroll}
        viewportSize={viewportSize}
        containerId={containerId}
        previewLayout={previewLayout}
        resizing={!!resizePreview || !!tracksPreview}
        getRenderedLayout={getRenderedLayout}
        focusedTileRef={focusedTileRef}
        viewportRef={viewportRef}
        pendingAnchor={pendingAnchorRef}
        zooming={zoomingRef}
        center={center}
        scrollTo={scrollTo}
        reveal={reveal}
        revealNextCell={revealNextCell}
        onAdd={readonly ? undefined : onAdd}
        onDelete={readonly ? undefined : onDelete}
        onDeleteSelected={readonly || !onDelete ? undefined : onDeleteSelected}
        onMove={onMove}
        onResize={onResize}
        onResizePreview={onResizePreview}
        onTracksChange={readonly ? undefined : onTracksChange}
        onTracksPreview={setTracksPreview}
      >
        {children}
      </BoardContextProvider>
    );
  },
);

BoardRoot.displayName = BOARD_ROOT_NAME;

/**
 * Range of tracks to render. With `both` growth it only ever extends while mounted: dropping the outermost
 * tile further in would otherwise remove the ground under the viewport, and the view would jump.
 */
const useRenderedRange = (range: TrackRange, growth: Growth): TrackRange => {
  const [rendered, setRendered] = useState(range);
  const next =
    growth === 'both'
      ? { start: Math.min(rendered.start, range.start), end: Math.max(rendered.end, range.end) }
      : range;
  if (next.start === rendered.start && next.end === rendered.end) {
    return rendered;
  }

  setRendered(next);
  return next;
};

/** True from the render in which `value` changes until the change has been painted. */
const useIsChanging = (value: unknown): boolean => {
  const [painted, setPainted] = useState(value);
  useEffect(() => {
    // The first frame callback still runs before the paint; the second runs after it.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setPainted(value));
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return painted !== value;
};

//
// Viewport
//

const BOARD_VIEWPORT_NAME = 'Board.Viewport';

type BoardViewportProps = Util.ThemedClassName<PropsWithChildren>;

const BoardViewport = ({ classNames, children }: BoardViewportProps) => {
  const {
    layout,
    extent,
    zoom,
    overscroll,
    scroll,
    viewportSize,
    keyboard,
    selection,
    getRenderedLayout,
    focusedTileRef,
    reveal,
    revealNextCell,
  } = useBoardContext(BOARD_VIEWPORT_NAME);

  // Here rather than on Board.Container, which may also hold controls that keep their own Tab stops (zoom, map).
  // Without an axis the group does nothing, so a board without `keyboard` is unchanged.
  const {
    ref: focusGroupRef,
    onKeyDown: onFocusGroupKeyDown,
    onFocus: onFocusGroupFocus,
    ...focusGroupProps
  } = useFocusGroup(keyboard ? { axis: 'grid', memorizeCurrent: true } : {});

  /** Tab between the current tile and the guides that resize it; false when focus should leave the board. */
  const tabBetweenGuides = (event: ReactKeyboardEvent<HTMLDivElement>): boolean => {
    const { currentTarget: viewport, target, shiftKey } = event;
    const tile = getCurrentItem(viewport);
    const position = layout.items[getTileId(tile, viewport) ?? ''];
    // The guides and tiles of a board in a tile are that board's.
    if (!tile || !position || !(target instanceof HTMLElement) || !isOnBoard(target, viewport)) {
      return false;
    }
    const guide = (axis: keyof Tracks, index: number) =>
      [
        ...viewport.querySelectorAll<HTMLElement>(`[role="separator"][data-axis="${axis}"][data-index="${index}"]`),
      ].find((element) => isOnBoard(element, viewport));
    const stops = [
      guide('cols', position.x + (position.w ?? 1) - 1),
      guide('rows', position.y + (position.h ?? 1) - 1),
      tile,
    ].filter((stop) => stop !== undefined);
    const index = stops.indexOf(target);
    // A guide of some other track was focused by a press; Tab returns from it to the tile.
    const other = index < 0 && target.matches('[role="separator"][data-axis]') && !shiftKey;
    const next = index < 0 ? (other ? tile : undefined) : stops[index + (shiftKey ? -1 : 1)];
    next?.focus({ preventScroll: true });
    return !!next;
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (keyboard && event.key === 'Tab' && tabBetweenGuides(event)) {
      event.preventDefault();
      return;
    }
    const from = getTileId(event.target, event.currentTarget);
    const extending = isBoardKey(event, 'extend');
    if (keyboard && from !== undefined && (extending || isBoardKey(event, 'navigate'))) {
      // Not left to the focus group, whose up and down stop where no tile is in line.
      event.preventDefault();
      const step = arrowStep(event.key);
      const to = nextTile(getRenderedLayout(), from, step);
      if (to === undefined) {
        const position = layout.items[from];
        if (position) {
          revealNextCell(position, step);
        }
      } else {
        findTile(event.currentTarget, to)?.focus({ preventScroll: true });
        reveal(layout.items[to]);
        if (extending && selection?.mode === 'multi') {
          selection.extend([from, to]);
        }
      }
      return;
    }
    onFocusGroupKeyDown(event);
  };

  // The browser may leave a tile that Tab enters partly out of view; the arrow keys scroll for themselves.
  const handleFocus = (event: FocusEvent<HTMLDivElement>) => {
    onFocusGroupFocus(event);
    focusedTileRef.current = getEnclosingTileId(event.target, event.currentTarget);
    const position = layout.items[getTileId(event.target, event.currentTarget) ?? ''];
    if (
      keyboard &&
      position &&
      getTileId(event.relatedTarget, event.currentTarget) === undefined &&
      event.target.matches(':focus-visible')
    ) {
      reveal(position);
    }
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    // The window losing focus leaves the active element as it is. An element that is removed reports no blur at all.
    if (event.target !== document.activeElement) {
      focusedTileRef.current = undefined;
    }
  };

  // A Card with an `onClick` is a button, which cannot be selected; a tile among keys is an option, so its click is
  // handled here.
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const tile = event.target instanceof Element ? event.target.closest(`[${TILE_ATTRIBUTE}]`) : null;
    const id = getTileId(tile, event.currentTarget);
    const position = layout.items[id ?? ''];
    // Content takes a click only once it is entered, and then the click is its own. The board may itself be in content.
    const content = event.target instanceof Element ? event.target.closest(`[${CONTENT_ATTRIBUTE}]`) : null;
    if (id === undefined || !position || (content && event.currentTarget.contains(content))) {
      return;
    }
    selection?.bind(id).onClick(event);
    reveal(position);
  };
  // The board's box starts at cell (0,0); the columns and rows before it lie in the leading margin.
  const width = extent.width - extent.lead.x;
  const height = extent.height - extent.lead.y;

  // A CSS transform scales the paint but not the layout box, so at zoom < 1 the board keeps its full
  // unscaled footprint. `voidX/Y` is that extra extent (unscaled minus scaled).
  const voidX = zoom < 1 ? width * (1 - zoom) : 0;
  const voidY = zoom < 1 ? height * (1 - zoom) : 0;
  // Left/top pad that centres a board smaller than the viewport (0 when it overflows). Computed
  // explicitly (shared with the scroll/zoom-anchor math) rather than via `m-auto`, which — combined
  // with the negative right margin below — would shove the board to one side and void the left/top.
  const padOptions = { viewport: viewportSize, board: extent, zoom, overscroll, scroll };
  const pad = boardPad(padOptions);
  const origin = boardOrigin(padOptions);

  return (
    // The board sits at `pad` (centring it when it fits, 0 + overscroll when it overflows) and sheds the
    // unscaled void on the right/bottom so the scrollable area matches the scaled board.
    // A zoom < 1 gives a scaled overview; drag/resize are disabled in that mode (see BoardCell).
    <div
      // `shrink-0`: as a flex item the board must keep its full width, else the row container shrinks
      // it and the right-hand overflow (incl. the overscroll margin) collapses.
      {...{ [VIEWPORT_ATTRIBUTE]: 'true' }}
      {...focusGroupProps}
      ref={focusGroupRef}
      role={keyboard ? (selection ? 'listbox' : 'list') : undefined}
      aria-multiselectable={(keyboard && selection?.mode === 'multi') || undefined}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onClick={keyboard ? handleClick : undefined}
      // No CSS transform transition — Board.Container drives the zoom (scale + scroll together) per
      // frame so the focal point stays fixed while zooming.
      className={mx('relative shrink-0', classNames)}
      style={{
        width,
        height,
        // Scale from the top-left so a content point maps to `point * zoom` on screen; Board.Container
        // compensates scroll on zoom to keep the anchor (selected tile / current centre) fixed.
        transform: zoom !== 1 ? `scale(${zoom})` : undefined,
        transformOrigin: '0 0',
        marginLeft: origin.x,
        marginTop: origin.y,
        marginRight: pad.x - voidX,
        marginBottom: pad.y - voidY,
      }}
    >
      {children}
    </div>
  );
};

BoardViewport.displayName = BOARD_VIEWPORT_NAME;

/** The element of a board's tile, given the board's viewport or what scrolls it. */
const findTile = (container: Element, id: string): HTMLElement | null => {
  const viewport = container.hasAttribute(VIEWPORT_ATTRIBUTE) ? container : findViewport(container);
  const tiles = container.querySelectorAll<HTMLElement>(`[${TILE_ATTRIBUTE}="${CSS.escape(id)}"]`);
  // A board in a tile may use the same ids.
  return [...tiles].find((tile) => viewport && isOnBoard(tile, viewport)) ?? null;
};

/** Whether the element is of the board with this viewport itself, not of a board in one of its tiles. */
const isOnBoard = (element: Element, viewport: Element): boolean =>
  element.closest(`[${VIEWPORT_ATTRIBUTE}]`) === viewport;

const findViewport = (container: Element): HTMLElement | null =>
  container.querySelector<HTMLElement>(`[${VIEWPORT_ATTRIBUTE}]`);

/** The item id of a tile's own element, not of the content inside it nor of a board in that content. */
const getTileId = (target: EventTarget | null, viewport: Element): string | undefined =>
  target instanceof Element && isOnBoard(target, viewport)
    ? (target.getAttribute(TILE_ATTRIBUTE) ?? undefined)
    : undefined;

/** The item id of the board's tile that the element is, or is anywhere in. */
const getEnclosingTileId = (element: Element, viewport: Element): string | undefined => {
  const selector = `[${TILE_ATTRIBUTE}]`;
  for (let tile = element.closest(selector); tile; tile = tile.parentElement?.closest(selector) ?? null) {
    const id = getTileId(tile, viewport);
    if (id) {
      return id;
    }
  }
  return undefined;
};

//
// Container
// NOTE: Scroll viewport; a custom edge auto-scroll fires while dragging/resizing near an edge.
//

const BOARD_CONTAINER_NAME = 'Board.Container';

const SCROLL_ORIENTATION = { x: 'horizontal', y: 'vertical', both: 'all' } as const;

type BoardContainerProps = Util.ThemedClassName<PropsWithChildren>;

const BoardContainer = Util.composable<HTMLDivElement>(({ children, ...props }, forwardedRef) => {
  const {
    viewportRef,
    pendingAnchor,
    zooming,
    center,
    resizing,
    zoom,
    selection,
    overscroll,
    initialScroll,
    scroll,
    growth,
    layout,
    tracks,
    gap,
    margin,
    extent,
  } = useBoardContext(BOARD_CONTAINER_NAME);
  const localRef = useRef<HTMLDivElement>(null);
  const ref = Hooks.composeRefs(localRef, viewportRef);

  // Read the live resizing flag from a ref so the mount-once auto-scroll effect always sees it.
  const resizingRef = useRef(resizing);
  resizingRef.current = resizing;

  // Latest state read from refs so the zoom-anchor effect depends only on `zoom` (so selecting a tile
  // at a constant zoom does NOT move the board).
  const anchorState = useRef({ selection, overscroll, scroll, layout, tracks, gap, margin, extent });
  anchorState.current = { selection, overscroll, scroll, layout, tracks, gap, margin, extent };

  // Keep the board anchored while zooming: animate the scale AND the scroll together each frame so the
  // anchor stays at the viewport centre for the whole animation (no post-animation shift). The anchor
  // is the centre of mass of the selected tiles, or — if nothing is selected — the current viewport
  // centre held fixed. Runs on zoom changes only (skips mount).
  const prevZoomRef = useRef(zoom);
  useEffect(() => {
    const element = localRef.current;
    const prevZoom = prevZoomRef.current;
    prevZoomRef.current = zoom;
    // Equal on mount, including StrictMode's second run of this effect.
    if (!element || prevZoom === zoom) {
      return;
    }

    const { selection, scroll, layout, tracks, gap, margin } = anchorState.current;
    // Capture the viewport size once — stable during the animation in a real pane (and avoids a
    // fluctuating measurement mid-animation).
    const viewport = { width: element.clientWidth, height: element.clientHeight };
    const board = findViewport(element);
    // Reads the extent afresh each frame, so a board that grows during the animation keeps its new size.
    const padOptionsAt = (scale: number) => {
      const { extent, overscroll, scroll } = anchorState.current;
      return { viewport, board: extent, zoom: scale, overscroll, scroll };
    };

    // Anchor point in unscaled, board-relative content coords.
    let anchor: { x: number; y: number };
    const ids = [...(selection?.value ?? [])].filter((id) => layout.items[id]);
    if (ids.length > 0) {
      // Centre of mass of the selected tiles' centres.
      let sumX = 0;
      let sumY = 0;
      for (const id of ids) {
        const position = layout.items[id];
        const rect = cellRect(
          { x: position.x, y: position.y, w: position.w ?? 1, h: position.h ?? 1 },
          tracks,
          gap,
          margin,
        );
        sumX += rect.left + rect.width / 2;
        sumY += rect.top + rect.height / 2;
      }
      anchor = { x: sumX / ids.length, y: sumY / ids.length };
    } else if (pendingAnchor.current) {
      // An incremental zoom captured the pre-zoom centre before the board (and scroll) shrank — use it
      // rather than the now-clamped scroll. Kept (not cleared) so a rapid follow-up zoom reuses it.
      anchor = pendingAnchor.current;
    } else {
      // Fallback (e.g. a programmatic zoom): hold whatever is currently at the viewport centre.
      anchor = viewportCenterAnchor({
        scroll: { left: element.scrollLeft, top: element.scrollTop },
        viewport,
        pad: boardOrigin(padOptionsAt(prevZoom)),
        zoom: prevZoom,
      });
    }

    // Drive the zoom ourselves (scale + scroll together) each frame, so the anchor stays at the
    // viewport centre for the whole animation — the selected tiles are the focal point, not the
    // board's top-left. We set the scale imperatively (overriding React's inline transform for the
    // ~duration); it lands on React's value at the end.
    const from = prevZoom;
    const to = zoom;
    const duration = ANIMATION_DURATION;
    const apply = (scale: number) => {
      const padOptions = padOptionsAt(scale);
      const origin = boardOrigin(padOptions);
      if (board) {
        const pad = boardPad(padOptions);
        // The board's own box starts at cell (0,0) (see Board.Viewport).
        const { width, height, lead } = padOptions.board;
        board.style.transform = scale === 1 ? '' : `scale(${scale})`;
        // Animate the footprint with the scale, not just the paint: a CSS transform leaves the
        // scrollable area at the layout size, so without this the scroll area stays sized for the
        // FINAL zoom while a frame's scroll target is computed for the (larger) intermediate scale —
        // the target overflows the collapsed scroll area and clamps (worst once the board fits). The
        // margins mirror Board.Viewport so the board lands exactly on React's values at the end.
        board.style.marginLeft = `${origin.x}px`;
        board.style.marginTop = `${origin.y}px`;
        board.style.marginRight = `${pad.x - (width - lead.x) * (1 - scale)}px`;
        board.style.marginBottom = `${pad.y - (height - lead.y) * (1 - scale)}px`;
      }
      const { left, top } = anchoredScroll({ anchor, viewport, pad: origin, zoom: scale });
      element.scrollLeft = scroll === 'y' ? 0 : left;
      element.scrollTop = scroll === 'x' ? 0 : top;
    };

    let frame = 0;
    let startTime: number | undefined;
    const step = (time: number) => {
      startTime ??= time;
      const t = Math.min(1, (time - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
      apply(from + (to - from) * eased);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      } else {
        // Settled: allow the next zoom to re-capture the anchor from the (now-stable) scroll.
        zooming.current = false;
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [zoom]);

  // Custom edge auto-scroll: engage only within a narrow edge band and ramp speed gently, so
  // scrolling starts near the edge (not early) and is smooth — pragmatic's `autoScrollForElements`
  // uses a large percentage-based hitbox at a fixed speed, with no public knob to soften either.
  // `dragover` drives it for tile moves (native HTML5 drag); `pointermove` (only while a resize is
  // active) drives it for the resize gesture. Both are gated so idle hover/scrollbar drags don't scroll.
  useEffect(() => {
    const element = localRef.current;
    invariant(element);

    const edge = 88;
    const maxSpeed = 8;
    let velocityX = 0;
    let velocityY = 0;
    let frame = 0;
    // Set while a resize drives the scroll, which then ends with it: Escape ends a resize before the pointer is up.
    let resizeDriven = false;

    const stop = () => {
      velocityX = 0;
      velocityY = 0;
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const tick = () => {
      if ((!velocityX && !velocityY) || (resizeDriven && !resizingRef.current)) {
        frame = 0;
        return;
      }
      element.scrollBy({ left: velocityX, top: velocityY });
      frame = requestAnimationFrame(tick);
    };
    // Ramp from 0 at the band's inner edge to maxSpeed at the very edge.
    const speed = (depth: number) => (Math.min(depth, edge) / edge) * maxSpeed;
    const track = (clientX: number, clientY: number) => {
      const rect = element.getBoundingClientRect();
      velocityX =
        scroll === 'y'
          ? 0
          : clientX < rect.left + edge
            ? -speed(rect.left + edge - clientX)
            : clientX > rect.right - edge
              ? speed(clientX - (rect.right - edge))
              : 0;
      velocityY =
        scroll === 'x'
          ? 0
          : clientY < rect.top + edge
            ? -speed(rect.top + edge - clientY)
            : clientY > rect.bottom - edge
              ? speed(clientY - (rect.bottom - edge))
              : 0;
      if ((velocityX || velocityY) && !frame) {
        frame = requestAnimationFrame(tick);
      }
    };

    const onDragOver = (event: DragEvent) => {
      // Mark the drag as handled so the browser's own (fast, jumpy) native autoscroll stays off and
      // only this custom, ramped scroll runs — otherwise the two compound into large uncontrolled jumps.
      event.preventDefault();
      resizeDriven = false;
      track(event.clientX, event.clientY);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (resizingRef.current) {
        resizeDriven = true;
        track(event.clientX, event.clientY);
      }
    };

    element.addEventListener('dragover', onDragOver);
    element.addEventListener('pointermove', onPointerMove);
    document.addEventListener('drop', stop);
    document.addEventListener('dragend', stop);
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
    return () => {
      stop();
      element.removeEventListener('dragover', onDragOver);
      element.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('drop', stop);
      document.removeEventListener('dragend', stop);
      document.removeEventListener('pointerup', stop);
      document.removeEventListener('pointercancel', stop);
    };
  }, [scroll]);

  // Center the board once on mount, before the first paint and without animation, so it starts
  // centered rather than scrolling into place from the top-left. A layout effect + instant jump
  // avoids the flicker the smooth scroll (used for later, explicit centering) would show here.
  // Deliberately NOT re-centering when the layout/size changes, so the viewport doesn't jump after a
  // drag or resize (`center` closes over `layout`, so it is intentionally excluded from the deps).
  useLayoutEffect(() => {
    // A board read from the top starts where the browser puts it: scrolled to its top-left corner.
    if (initialScroll === 'start') {
      return;
    }
    center(undefined, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    // Forward the composable props + ref to ScrollArea.Root so this can be the `asChild` target of a
    // parent slot (e.g. `<Panel.Content asChild><Board.Container/></Panel.Content>`).
    <ScrollArea.Root orientation={SCROLL_ORIENTATION[scroll]} {...Util.composableProps(props)} ref={forwardedRef}>
      {/* `flex` so the viewport's `m-auto` centers the board; overflow scrolls both axes. (Scroll-snap
          was removed: proximity snapping re-snapped the viewport after programmatic scrolls, fighting
          the zoom-anchor / auto-scroll compensation.) */}
      <ScrollArea.Viewport
        ref={ref}
        classNames={mx(
          'flex',
          // A vertical ScrollArea leaves the other axis at the computed `auto`, which would still scroll.
          scroll === 'y' && 'overflow-x-hidden',
          // The Root keeps the view in place when the board grows up; the browser's own anchoring would add to it.
          growth === 'both' && '[overflow-anchor:none]',
        )}
      >
        {children}
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
});

BoardContainer.displayName = BOARD_CONTAINER_NAME;

//
// Content
//

const BOARD_CONTENT_NAME = 'Board.Content';

type BoardContentProps = Util.ThemedClassName<ComponentPropsWithoutRef<'div'>>;

const BoardContent = ({ classNames, children, ...props }: BoardContentProps) => {
  return (
    <div className={mx('relative', classNames)} {...props}>
      {children}
    </div>
  );
};

BoardContent.displayName = BOARD_CONTENT_NAME;

//
// Backdrop
//

const BOARD_BACKDROP_NAME = 'Board.Backdrop';

type BoardBackdropProps = {
  /** Outline each cell (default true). */
  borders?: boolean;
};

const BoardBackdrop = ({ borders = true }: BoardBackdropProps) => {
  const { tracks, gap, margin, columns, rows, debug, containerId, keyboard, readonly, onAdd } =
    useBoardContext(BOARD_BACKDROP_NAME);

  const cells = useMemo(() => {
    const cells: { position: { x: number; y: number }; rect: Rect }[] = [];
    for (let y = rows.start; y < rows.end; y++) {
      for (let x = columns.start; x < columns.end; x++) {
        cells.push({ position: { x, y }, rect: cellRect({ x, y, w: 1, h: 1 }, tracks, gap, margin) });
      }
    }

    return cells;
  }, [columns, rows, tracks, gap, margin]);

  return (
    <div className='dx-cover'>
      {cells.map(({ position, rect }) => (
        <BoardDropTarget
          key={`${position.x},${position.y}`}
          position={position}
          rect={rect}
          containerId={containerId}
          borders={borders}
          debug={debug}
          tabbable={!keyboard}
          onAddClick={readonly ? undefined : () => onAdd?.({ x: position.x, y: position.y, w: 1, h: 1 })}
        />
      ))}
    </div>
  );
};

BoardBackdrop.displayName = BOARD_BACKDROP_NAME;

type BoardDropTargetProps = {
  position: { x: number; y: number };
  rect: Rect;
  containerId: string;
  borders: boolean;
  debug?: boolean;
  tabbable: boolean;
  onAddClick?: () => void;
};

const BoardDropTarget = ({
  position,
  rect,
  containerId,
  borders,
  debug,
  tabbable,
  onAddClick,
}: BoardDropTargetProps) => {
  const { t } = Hooks.useTranslation(translationKey);

  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    invariant(ref.current);
    return dropTargetForElements({
      element: ref.current,
      getData: () => ({ type: 'placeholder', containerId, location: position }) satisfies DndPlaceholderData,
      // Only this board's own tiles may be dropped here (same-container move; no cross-container yet).
      // The active-target highlight is drawn as the dragged tile's full footprint outline (see BoardCell),
      // so individual cells don't need their own ring.
      canDrop: ({ source }) => getSourceData(source)?.containerId === containerId,
    });
  }, [containerId, position.x, position.y]);

  return (
    <div
      ref={ref}
      data-cell={`${position.x},${position.y}`}
      style={rect}
      className={mx(
        'group/cell absolute flex items-center justify-center rounded-sm opacity-50',
        borders && 'border border-dashed border-separator',
      )}
    >
      {debug && (
        <span className='pointer-events-none select-none font-mono text-xs opacity-40 transition-opacity group-hover/cell:opacity-0'>
          {position.x},{position.y}
        </span>
      )}
      {onAddClick && (
        <Button.Root
          icon='ph--plus--regular'
          iconOnly
          label={t('add-object.button')}
          tabIndex={tabbable ? undefined : -1}
          classNames='absolute aspect-square opacity-0 transition-opacity duration-300 group-hover/cell:opacity-100'
          onClick={onAddClick}
        />
      )}
    </div>
  );
};

//
// Zoom
//

const BOARD_ZOOM_NAME = 'Board.Zoom';

type BoardZoomProps = Util.ThemedClassName<{}>;

// A compact −/+ zoom control (reusing the shared IconButton). Stepping is clamped to [minZoom, 1].
const BoardZoom = ({ classNames }: BoardZoomProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { zoom, minZoom, zoomIn, zoomOut } = useBoardContext(BOARD_ZOOM_NAME);
  return (
    <div role='group' className={mx('flex items-center rounded-sm dx-modal-surface', classNames)}>
      <Button.Root
        icon='ph--minus--regular'
        iconOnly
        label={t('zoom-out.button')}
        disabled={zoom <= minZoom}
        onClick={zoomOut}
      />
      <Button.Root
        icon='ph--plus--regular'
        iconOnly
        label={t('zoom-in.button')}
        disabled={zoom >= 1}
        onClick={zoomIn}
      />
    </div>
  );
};

BoardZoom.displayName = BOARD_ZOOM_NAME;

//
// Map
// NOTE: A compact overview: every tile drawn as a proportional rect within the board's column/row extent.
// Dragging in it scrolls the board; a press outside the viewport outline first centers the viewport there.
//

const BOARD_MAP_NAME = 'Board.Map';

type BoardMapProps = Util.ThemedClassName<{}>;

const BoardMap = ({ classNames }: BoardMapProps) => {
  const { layout, extent, tracks, gap, margin, selection, viewportRef, scrollTo } = useBoardContext(BOARD_MAP_NAME);
  // Match the grid's pixel aspect (not the viewport's), and place tiles by their exact rects so the
  // map is a faithful scale model of the board.
  const { width, height, lead } = extent;
  const tiles = useMemo(() => Object.entries(layout.items), [layout.items]);

  // The visible region as a fraction of the board, derived purely from live DOM geometry (the scaled
  // board rect vs the viewport rect). Reading the actual transform each update keeps the outline exact
  // even mid-zoom — deriving it from scroll + the React zoom would lag the animation (scroll moves per
  // frame while zoom is already at its final value) and the outline would jump.
  const [view, setView] = useState({ left: 0, top: 0, width: 0, height: 0 });
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) {
      return;
    }
    const update = () => {
      const measured = measureView(el);
      if (measured) {
        setView(measured.view);
      }
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
    // A track before cell 0 that changes size moves the board under the viewport without a scroll.
  }, [viewportRef, extent]);

  const drag = useRef<MapDrag | null>(null);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = viewportRef.current;
    const measured = el && measureView(el);
    if (event.button !== 0 || !measured || drag.current) {
      return;
    }

    // Keeps the press from starting a text selection.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const map = event.currentTarget;
    const box = map.getBoundingClientRect();
    const { view, scale } = measured;
    // Board px per map px.
    const ratio = width / map.clientWidth;
    const x = (event.clientX - box.left - map.clientLeft) * ratio - lead.x;
    const y = (event.clientY - box.top - map.clientTop) * ratio - lead.y;
    const inside = x >= view.left && x <= view.left + view.width && y >= view.top && y <= view.top + view.height;
    if (!inside) {
      scrollTo(
        el.scrollLeft + (x - view.left - view.width / 2) * scale,
        el.scrollTop + (y - view.top - view.height / 2) * scale,
      );
    }
    drag.current = {
      pointerId: event.pointerId,
      client: { x: event.clientX, y: event.clientY },
      scroll: { left: el.scrollLeft, top: el.scrollTop },
      ratio: ratio * scale,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (state?.pointerId === event.pointerId) {
      scrollTo(
        state.scroll.left + (event.clientX - state.client.x) * state.ratio,
        state.scroll.top + (event.clientY - state.client.y) * state.ratio,
      );
    }
  };

  /** Only the pointer that started the drag ends it. */
  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) {
      drag.current = null;
    }
  };

  const viewport = {
    left: ((view.left + lead.x) / width) * 100,
    top: ((view.top + lead.y) / height) * 100,
    width: (view.width / width) * 100,
    height: (view.height / height) * 100,
  };

  return (
    <div
      data-dx-board-map='true'
      className={mx(
        'relative cursor-grab touch-none overflow-hidden rounded-sm border border-separator dx-modal-surface active:cursor-grabbing',
        classNames,
      )}
      style={{ aspectRatio: `${width} / ${height}` }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
    >
      {tiles.map(([id, position]) => {
        const rect = cellRect(
          { x: position.x, y: position.y, w: position.w ?? 1, h: position.h ?? 1 },
          tracks,
          gap,
          margin,
        );
        return (
          <div
            key={id}
            // Neutral fill (the separator token, matching the cell borders), the selection colour when selected.
            className={mx('absolute rounded-[1px]', selection?.value.has(id) ? 'bg-focus' : 'bg-separator')}
            style={{
              left: `${((rect.left + lead.x) / width) * 100}%`,
              top: `${((rect.top + lead.y) / height) * 100}%`,
              width: `${(rect.width / width) * 100}%`,
              height: `${(rect.height / height) * 100}%`,
            }}
          />
        );
      })}
      {/* The current viewport, outlined over the board (clips to the map when it extends past bounds). */}
      {view.width > 0 && (
        <div
          data-dx-board-map-viewport='true'
          className='pointer-events-none absolute rounded-[1px] border border-accent-bg'
          style={{
            left: `${viewport.left}%`,
            top: `${viewport.top}%`,
            width: `${viewport.width}%`,
            height: `${viewport.height}%`,
          }}
        />
      )}
    </div>
  );
};

BoardMap.displayName = BOARD_MAP_NAME;

type MapDrag = {
  pointerId: number;
  client: Point;
  /** Scroll offset when the drag started. */
  scroll: Scroll;
  /** Scroll px per pointer px. */
  ratio: number;
};

/** Visible region of the board in unscaled px relative to cell (0,0)'s corner, and the scale it is drawn at. */
const measureView = (element: HTMLElement): { view: Rect; scale: number } | undefined => {
  const board = findViewport(element);
  if (!board) {
    return undefined;
  }

  const outer = element.getBoundingClientRect();
  const inner = board.getBoundingClientRect();
  const scale = inner.width / board.offsetWidth || 1;
  return {
    view: {
      left: (outer.left - inner.left) / scale,
      top: (outer.top - inner.top) / scale,
      width: outer.width / scale,
      height: outer.height / scale,
    },
    scale,
  };
};

//
// Board
//

export const Board = {
  Root: BoardRoot,
  Container: BoardContainer,
  Viewport: BoardViewport,
  Content: BoardContent,
  Backdrop: BoardBackdrop,
  Guides: BoardGuides,
  Cell: BoardCell,
  Zoom: BoardZoom,
  Map: BoardMap,
};

export type {
  BoardBackdropProps,
  BoardCellProps,
  BoardContainerProps,
  BoardContentProps,
  BoardGuidesProps,
  BoardMapProps,
  BoardRootProps,
  BoardViewportProps,
  BoardZoomProps,
};
