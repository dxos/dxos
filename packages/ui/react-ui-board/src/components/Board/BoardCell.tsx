//
// Copyright 2026 DXOS.org
//

import { draggable } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview';
import { preserveOffsetOnSource } from '@atlaskit/pragmatic-drag-and-drop/element/preserve-offset-on-source';
import { setCustomNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview';
import { preventUnhandled } from '@atlaskit/pragmatic-drag-and-drop/prevent-unhandled';
import React, {
  type CSSProperties,
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';

import { type Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { INITIAL_FOCUS_ATTRIBUTE, findFocusableAt, findFocusableIn, useFocusGroup } from '@dxos/react-focus';
import { type DndTileData, useDndRootContext } from '@dxos/react-ui-dnd';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as DragHandle from '@dxos/react-ui/DragHandle';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { BoardTileContextProvider, CONTENT_ATTRIBUTE, TILE_ATTRIBUTE, useBoardContext } from './BoardContext.ts';
import { type GridConstraints, type GridPosition, applyConstraints, isSamePosition } from './engine.ts';
import { cellRect } from './geometry.ts';
import { arrowStep, isBoardKey } from './keys.ts';
import { type TrackAxis, nearestSpan, spanSize, trackSize } from './tracks.ts';

type DragState = 'idle' | 'dragging';

const BOARD_CELL_NAME = 'Board.Cell';

export type BoardCellProps<T extends Type.AnyObj = any> = Util.ThemedClassName<
  PropsWithChildren<{
    item: T;
    /** This item's current position/size in grid cells (its entry in the board layout). */
    layout: GridPosition;
    /** Rendered in the header row next to the drag handle. */
    title?: ReactNode;
    draggable?: boolean;
    /** Resize bounds in cells; enforced when the user drags the resize handle. */
    constraints?: GridConstraints;
  }>
>;

/** Put the caret of the text being edited at a point on the screen, where a click would have put it. */
const setCaret = (editor: HTMLElement, { x, y }: { x: number; y: number }) => {
  // Older Safari has no `caretPositionFromPoint`; the caret stays where the editor had it.
  const caret = 'caretPositionFromPoint' in document ? document.caretPositionFromPoint(x, y) : null;
  if (caret && editor.contains(caret.offsetNode)) {
    document.getSelection()?.collapse(caret.offsetNode, caret.offset);
    // The browser's own event comes later, and an editor that updates before it puts its old caret back.
    document.dispatchEvent(new Event('selectionchange'));
  }
};

/**
 * A single draggable, resizable tile positioned by absolute pixel rect derived from its grid cell.
 * Movement is resolved by the `Board.Root` container handler (registered with `Dnd.Root`); this
 * component only originates the drag. Resize is a local pointer-delta gesture (not a Dnd tile drag)
 * that snaps to cell size and calls `onResize` from context on drop.
 */
export const BoardCell = ({
  classNames,
  children,
  item,
  layout,
  title,
  draggable: isDraggable,
  constraints,
}: BoardCellProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const {
    tracks,
    gap,
    margin,
    bounds,
    columns,
    zoom,
    tracksMoving,
    layout: boardLayout,
    selection,
    keyboard,
    getRenderedLayout,
    containerId,
    readonly,
    reveal,
    onMove,
    onResize,
    onResizePreview,
    onDelete,
    onDeleteSelected,
    previewLayout,
    viewportRef,
  } = useBoardContext(BOARD_CELL_NAME);
  const selectable = !!selection;
  const binding = selection?.bind(item.id);
  // Any active drag makes every tile transparent to pointer events so the backdrop drop-target cells
  // beneath them (incl. cells under an occupied tile) receive the drag — required for push-on-drop.
  const { dragging } = useDndRootContext(BOARD_CELL_NAME);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const dragHandleRef = useRef<HTMLButtonElement | null>(null);
  const resizeHandleRef = useRef<HTMLButtonElement | null>(null);
  const [dragState, setDragState] = useState<DragState>('idle');
  // The native drag preview follows the cursor; captured at the source's px size so it can't rescale.
  const [preview, setPreview] = useState<{ container: HTMLElement; width: number; height: number } | null>(null);
  // Live resize outline (px) shown while dragging the resize handle; the tile itself only resizes on release.
  const [resizeGhost, setResizeGhost] = useState<{ width: number; height: number } | null>(null);
  // Last pointer position during a resize, so the outline can be recomputed on scroll (no pointer move).
  const lastPointer = useRef<{ x: number; y: number } | null>(null);

  // Move: originate a Dnd tile drag; the actual move is applied by Board.Root's container handler.
  useEffect(() => {
    invariant(rootRef.current);
    invariant(dragHandleRef.current);
    return draggable({
      element: rootRef.current,
      dragHandle: dragHandleRef.current,
      canDrag: () => isDraggable !== false && !readonly && zoom >= 1,
      getInitialData: () =>
        ({
          type: 'tile',
          containerId,
          id: item.id,
          data: item,
          location: { x: layout.x, y: layout.y },
        }) satisfies DndTileData,
      // Render a custom preview sized to the source tile so the dragged image keeps the tile's exact
      // dimensions (the native preview rescales on high-DPI displays, making the tile appear larger).
      onGenerateDragPreview: ({ location, nativeSetDragImage }) => {
        const element = rootRef.current;
        invariant(element);
        const bounds = element.getBoundingClientRect();
        setCustomNativeDragPreview({
          nativeSetDragImage,
          getOffset: preserveOffsetOnSource({ element, input: location.current.input }),
          render: ({ container }) => {
            setPreview({ container, width: bounds.width, height: bounds.height });
            return () => setPreview(null);
          },
        });
      },
      onDragStart: () => {
        setDragState('dragging');
      },
      onDrop: () => {
        setDragState('idle');
      },
    });
  }, [isDraggable, readonly, zoom, containerId, item, layout.x, layout.y]);

  // Hide the drag handle on a readonly board and while this tile is being dragged, toggling the element's visibility directly
  // (no wrapper) so the header grid layout is untouched and the drag stays bound to the handle.
  useEffect(() => {
    const handle = dragHandleRef.current;
    if (handle) {
      handle.style.visibility = readonly || dragState === 'dragging' ? 'hidden' : '';
    }
  }, [readonly, dragState]);

  // Hide the resize corner during a move (`dragging`) or an in-progress resize (`resizeGhost`) by
  // toggling visibility only. The handle must stay MOUNTED — the resize draggable binds to it once and
  // isn't re-created when a move ends, so unmounting it (e.g. `!dragging` in JSX) would leave a
  // re-appeared handle with no drag binding.
  useEffect(() => {
    const handle = resizeHandleRef.current;
    if (handle) {
      handle.style.visibility = dragging || resizeGhost || zoom < 1 ? 'hidden' : '';
    }
  }, [dragging, resizeGhost, zoom]);

  // Whole-cell size within the constraints. Width is capped to the space remaining to the right edge so growing a tile
  // at the edge caps its width rather than shifting it left (which the resolver's clamp would otherwise do); height
  // likewise when the rows are bounded.
  const maxW = Math.max(1, columns.end - layout.x);
  const maxH = Math.max(1, (bounds?.maxRows ?? Infinity) - layout.y);
  const capSize = useCallback(
    (size: { w: number; h: number }) => {
      const { w, h } = applyConstraints(size, constraints);
      return { w: Math.min(w, maxW), h: Math.min(h, maxH) };
    },
    [constraints, maxW, maxH],
  );

  // Resize: a plain pointer drag (not a Dnd tile) on a corner handle. The size is derived from the
  // LIVE positions of the tile and the pointer (both viewport coords via getBoundingClientRect), so
  // auto-scroll is accounted for automatically — a `scroll` listener recomputes while scrolling even
  // without pointer movement. The outline magnetizes to whole cells; the final snap happens on drop.
  useEffect(() => {
    const handle = resizeHandleRef.current;
    const viewport = viewportRef.current;
    if (!handle || readonly || zoom < 1) {
      return;
    }

    // Raw px extent from the tile's top-left corner to the pointer, floored at one cell.
    const rawSize = () => {
      const el = rootRef.current;
      const pointer = lastPointer.current;
      if (!el || !pointer) {
        return null;
      }
      const tile = el.getBoundingClientRect();
      return {
        width: Math.max(trackSize(tracks.cols, layout.x), pointer.x - tile.left),
        height: Math.max(trackSize(tracks.rows, layout.y), pointer.y - tile.top),
      };
    };
    const cellsFor = (raw: { width: number; height: number }) =>
      capSize({
        w: nearestSpan(tracks.cols, layout.x, raw.width, gap),
        h: nearestSpan(tracks.rows, layout.y, raw.height, gap),
      });
    // Update the free (magnetic) outline AND report the snapped size so the engine runs live and the
    // other tiles move out of the way during the resize — the same behaviour as a move.
    const update = () => {
      const raw = rawSize();
      if (raw) {
        setResizeGhost({
          width: magnetize(raw.width, tracks.cols, layout.x, gap),
          height: magnetize(raw.height, tracks.rows, layout.y, gap),
        });
        onResizePreview(item.id, cellsFor(raw));
      }
    };

    const cleanup = draggable({
      element: handle,
      onGenerateDragPreview: ({ nativeSetDragImage }) => {
        disableNativeDragPreview({ nativeSetDragImage });
        preventUnhandled.start();
      },
      onDragStart: ({ location }) => {
        lastPointer.current = { x: location.current.input.clientX, y: location.current.input.clientY };
        viewport?.addEventListener('scroll', update);
        update();
      },
      onDrag: ({ location }) => {
        lastPointer.current = { x: location.current.input.clientX, y: location.current.input.clientY };
        update();
      },
      onDrop: () => {
        viewport?.removeEventListener('scroll', update);
        const raw = rawSize();
        setResizeGhost(null);
        lastPointer.current = null;
        onResizePreview(item.id, null);
        if (raw) {
          onResize(item.id, cellsFor(raw), constraints);
        }
      },
    });

    return () => {
      viewport?.removeEventListener('scroll', update);
      onResizePreview(item.id, null);
      cleanup();
    };
  }, [
    readonly,
    zoom,
    tracks,
    gap,
    capSize,
    layout.x,
    layout.y,
    item.id,
    constraints,
    onResize,
    onResizePreview,
    viewportRef,
  ]);

  // A tile owns the keys inside it (Escape returns to it), which also keeps the board's arrows out of its content.
  const {
    ref: focusGroupRef,
    onKeyDown: onFocusGroupKeyDown,
    ...focusGroupProps
  } = useFocusGroup(keyboard ? { tabBehavior: 'unlimited', ignoreKeys: ['Enter'] } : {});
  const composedRef = Hooks.useComposedRefs<HTMLDivElement>(rootRef, focusGroupRef);

  // Where a key put this tile: show it once the new layout, and any growth of the board, has been laid out. The host's
  // next layout settles it, whether or not it moved this tile, so that a later move is not taken for the key's.
  const revealPending = useRef<GridPosition>(undefined);
  useEffect(() => {
    const pending = revealPending.current;
    revealPending.current = undefined;
    if (pending && isSamePosition(pending, layout)) {
      reveal(layout);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardLayout]);

  // A press on the drag handle focuses the handle, a button, where the board's keys do nothing. Its tile takes focus once
  // the press is over, since moving focus during it stops the browser from starting a drag.
  const focusFromHandle = () => {
    if (dragHandleRef.current?.contains(document.activeElement)) {
      rootRef.current?.focus({ preventScroll: true });
    }
  };

  // The browser drops focus when a drag starts; a drag of something in the content also ends here, and is not the tile's.
  const handleDragEnd = (event: DragEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      event.currentTarget.focus({ preventScroll: true });
    }
  };

  // Among keys the content is inert until it is entered, so that the wheel, a click and a drag over a document or a
  // diagram are the board's; it is entered while it has focus.
  const [entered, setEntered] = useState(false);

  // Content that removes its focused element (a label's editor, once done) drops focus on the page, with no blur React
  // reports, so the tile would stay entered and deaf to its keys: focus goes back to what the element was in.
  const focusPath = useRef<HTMLElement[]>([]);
  useEffect(() => {
    const content = contentRef.current;
    if (!entered || !content) {
      return;
    }
    const observer = new MutationObserver(() => {
      const [focused, ...ancestors] = focusPath.current;
      if (focused && !focused.isConnected && document.activeElement === document.body) {
        (ancestors.find((element) => element.isConnected && element.tabIndex >= 0) ?? content).focus({
          preventScroll: true,
        });
      }
    });
    observer.observe(content, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [entered]);

  // Leaving waits for the focus that follows a blur: one that lands in a menu the content opened is still in the content,
  // and closing the content first would take the menu with it.
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const handleContentFocus = (event: FocusEvent<HTMLDivElement>) => {
    clearTimeout(leaving.current);
    const path: HTMLElement[] = [];
    for (
      let element: Element | null = event.target;
      element && element !== event.currentTarget;
      element = element.parentElement
    ) {
      if (element instanceof HTMLElement) {
        path.push(element);
      }
    }
    // Focus in a menu the content opened, which is outside it in the document, counts as in the content.
    focusPath.current = event.currentTarget.contains(event.target) ? path : [];
    setEntered(true);
  };

  /**
   * Focus the content: the control or tab stop at `point`, else the first control in what the content marks for initial focus or in all
   * of it, else the content itself, which may only scroll.
   */
  const enterContent = (point?: { x: number; y: number }): boolean => {
    const content = contentRef.current;
    if (!content) {
      return false;
    }
    // Inert content cannot take focus.
    flushSync(() => setEntered(true));
    const target =
      (point && findFocusableAt(document.elementFromPoint(point.x, point.y), content)) ??
      findFocusableIn(content.querySelector<HTMLElement>(`[${INITIAL_FOCUS_ATTRIBUTE}]`) ?? content) ??
      content;
    target.focus({ preventScroll: true });
    if (point && target.isContentEditable) {
      setCaret(target, point);
    }
    return true;
  };

  const handleDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    // The tile's own buttons keep their clicks, and content already entered its own double-click. The tile may itself be
    // in the content of another board's.
    const owner = event.target instanceof Element ? event.target.closest(`button,[${CONTENT_ATTRIBUTE}]`) : null;
    if (!owner || !event.currentTarget.contains(owner)) {
      enterContent({ x: event.clientX, y: event.clientY });
    }
  };

  const handleContentBlur = (event: FocusEvent<HTMLDivElement>) => {
    // The window losing focus blurs the content too, but leaves it the active element.
    if (event.target !== document.activeElement && !event.currentTarget.contains(event.relatedTarget)) {
      clearTimeout(leaving.current);
      leaving.current = setTimeout(() => setEntered(false));
    }
  };

  /** Act on a key pressed on the tile itself; false leaves it to the board and the browser. */
  const handleTileKey = (event: KeyboardEvent<HTMLDivElement>): boolean => {
    if (isBoardKey(event, 'enter')) {
      return enterContent();
    }
    if (isBoardKey(event, 'cancel') && selection && selection.value.size > 0) {
      selection.clear();
      return true;
    }
    if (isBoardKey(event, 'toggle') && selection) {
      selection.toggle(item.id);
      return true;
    }
    if (isBoardKey(event, 'selectAll') && selection?.mode === 'multi') {
      selection.select(Object.keys(getRenderedLayout().items));
      return true;
    }
    if (isBoardKey(event, 'delete') && onDeleteSelected) {
      // Focus has moved on to a tile that the press was not meant for.
      if (!event.repeat) {
        onDeleteSelected(item.id);
      }
      return true;
    }

    // The same conditions as a pointer drag.
    if (readonly || zoom < 1) {
      return false;
    }
    const step = arrowStep(event.key);
    if (isBoardKey(event, 'move') && isDraggable !== false) {
      revealPending.current = onMove(item.id, { x: layout.x + step.x, y: layout.y + step.y }, constraints);
      return true;
    }
    if (isBoardKey(event, 'resize')) {
      const size = capSize({
        w: Math.max(1, (layout.w ?? 1) + step.x),
        h: Math.max(1, (layout.h ?? 1) + step.y),
      });
      revealPending.current = onResize(item.id, size, constraints);
      return true;
    }
    return false;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onFocusGroupKeyDown(event);
    if (!event.defaultPrevented && event.target === event.currentTarget && handleTileKey(event)) {
      event.preventDefault();
    }
  };

  // Non-dragged tiles render at their previewed position during a drag (animating out of the way),
  // and spring back to `layout` when the drag ends. The dragged tile itself stays put (its preview
  // clone follows the cursor), so it uses its committed layout.
  // Every tile — including the one being dragged — renders at its previewed position so it glides
  // to where it will land (cell-to-cell) during the drag and is already there on drop, rather than
  // snapping back from its original cell. The cursor-following clone is the "picked up" copy.
  const effectiveLayout = previewLayout ? (previewLayout.items[item.id] ?? layout) : layout;
  const rect = cellRect(span(effectiveLayout), tracks, gap, margin);

  // While this tile is dragged, outline the FULL w×h footprint it will occupy at the target cell
  // (not just the 1x1 cell under the cursor) so the landing area reads as one blue-bordered region.
  const moveTarget =
    dragging && dragging.source.data.id === item.id && dragging.target?.data.type === 'placeholder'
      ? dragging.target.data.location
      : undefined;
  const moveGhost = moveTarget
    ? cellRect({ x: moveTarget.x, y: moveTarget.y, w: layout.w ?? 1, h: layout.h ?? 1 }, tracks, gap, margin)
    : undefined;

  return (
    <>
      <Card.Root
        classNames={mx(
          CARD_CLASS,
          'absolute',
          // Animate position/size changes so displaced tiles glide out of the way (and spring back),
          // and a resized tile grows smoothly.
          !tracksMoving && 'transition-[left,top,width,height] duration-200 ease-out',
          dragState === 'dragging' && 'opacity-50',
          // Transparent to pointer events during ANY drag so a tile can be dropped onto an occupied
          // cell (pushing the occupant) or back onto its own footprint.
          !!dragging && 'pointer-events-none',
          selectable && 'cursor-pointer',
          // A double-click or a Shift-click would otherwise select the tile's text.
          keyboard && 'select-none',
          (selectable || keyboard) && 'dx-focus-item',
          classNames,
        )}
        style={{ ...rect, ...sizeOverride }}
        {...focusGroupProps}
        {...{ [TILE_ATTRIBUTE]: item.id }}
        ref={composedRef}
        role={keyboard ? (selectable ? 'option' : 'listitem') : undefined}
        tabIndex={keyboard ? 0 : undefined}
        aria-selected={binding?.['aria-selected']}
        // Board.Viewport handles the click when the tile is an option.
        onClick={keyboard ? undefined : binding?.onClick}
        onKeyDown={keyboard ? handleKeyDown : undefined}
        data-entered={entered ? '' : undefined}
        onDoubleClick={keyboard ? handleDoubleClick : undefined}
        onPointerUp={keyboard ? focusFromHandle : undefined}
        onDragEnd={keyboard ? handleDragEnd : undefined}
      >
        <Card.Header>
          <DragHandle.DragHandle ref={dragHandleRef} />
          {title}
          {onDelete && (
            <Layout.Block rail='end'>
              <Button.Root
                variant='ghost'
                icon='ph--x--regular'
                iconOnly
                label={t('delete-object.button')}
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(item.id);
                }}
              />
            </Layout.Block>
          )}
        </Card.Header>
        {/* The body takes the height the header leaves, so content that fills its parent fills the tile. */}
        {children && (
          <div
            className={mx(
              BODY_CLASS,
              'outline-none',
              // Content at the end of its scroll keeps the wheel, rather than handing it on to the board.
              entered && 'cursor-auto select-text overscroll-contain',
            )}
            {...(keyboard && {
              [CONTENT_ATTRIBUTE]: '',
              inert: !entered,
              // A press on content that takes no focus of its own stays in the content.
              tabIndex: -1,
              onFocus: handleContentFocus,
              onBlur: handleContentBlur,
            })}
            ref={contentRef}
          >
            <BoardTileContextProvider active={!keyboard || entered}>{children}</BoardTileContextProvider>
          </div>
        )}
      </Card.Root>

      {/* Resize handle: a sibling (not clipped by the card's overflow/rounding) straddling the
          bottom-right corner so the resize cursor appears right at the tile's edge. Always mounted
          (its drag binding must persist); hidden via visibility during move/resize (see effect). */}
      {!readonly && (
        <button
          ref={resizeHandleRef}
          type='button'
          aria-label={t('resize-object.button')}
          tabIndex={keyboard ? -1 : undefined}
          className='group/resize absolute z-20 size-6 cursor-nwse-resize touch-none'
          style={{ left: rect.left + rect.width - 12, top: rect.top + rect.height - 12 }}
        >
          <span className='absolute bottom-1.5 right-1.5 size-2 border-separator opacity-50 transition-opacity border-b-2 border-r-2 group-hover/resize:opacity-100' />
        </button>
      )}

      {/* Move outline: the full footprint the tile will occupy at the target cell. */}
      {moveGhost && (
        <div className='pointer-events-none absolute z-10 rounded-md ring-2 ring-accent-bg' style={moveGhost} />
      )}

      {/* Resize outline: previews the target size while dragging the handle; the tile snaps to whole
          cells only on release (see the resize draggable's onDrop). */}
      {resizeGhost && (
        <div
          className='pointer-events-none absolute z-10 rounded-md ring-2 ring-accent-bg'
          style={{ left: rect.left, top: rect.top, width: resizeGhost.width, height: resizeGhost.height }}
        />
      )}

      {/* Drag preview: a same-sized clone following the cursor (see onGenerateDragPreview). */}
      {preview &&
        createPortal(
          <Card.Root
            classNames={mx(CARD_CLASS, classNames)}
            style={{ width: preview.width, height: preview.height, ...sizeOverride }}
          >
            <Card.Header>
              <DragHandle.DragHandle />
              {title}
            </Card.Header>
            {children && <div className={BODY_CLASS}>{children}</div>}
          </Card.Root>,
          preview.container,
        )}
    </>
  );
};

// The same room at a tile's sides as at its top and bottom, so a surface that fills the body has an even frame.
const CARD_CLASS = '[--dx-card-inset:var(--dx-gap-size)]';

const BODY_CLASS = 'relative grow basis-0 min-h-0 overflow-hidden';

// The grid controls tile size via an explicit px rect; neutralize `Card.Root`'s readable-width
// (min/max inline-size) and min-height defaults so a multi-cell tile isn't clamped to a single card.
const sizeOverride: CSSProperties = {
  minInlineSize: 0,
  maxInlineSize: 'none',
  minBlockSize: 0,
  maxBlockSize: 'none',
};

BoardCell.displayName = BOARD_CELL_NAME;

// Resolve a position's optional span to a concrete w×h rect for geometry.
const span = (position: GridPosition): { x: number; y: number; w: number; h: number } => ({
  x: position.x,
  y: position.y,
  w: position.w ?? 1,
  h: position.h ?? 1,
});

/**
 * Pull a raw px extent (from the start of track `index`) to the nearest whole-track extent only when it
 * comes within `snapPx` of it, otherwise leave it free — a light "magnetic to the grid" pull near track edges.
 */
const magnetize = (raw: number, axis: TrackAxis, index: number, gap: number, snapPx = 16): number => {
  const snapped = spanSize(axis, index, nearestSpan(axis, index, raw, gap), gap);
  return Math.abs(raw - snapped) <= snapPx ? snapped : raw;
};
