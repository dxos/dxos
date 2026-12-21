//
// Copyright 2026 DXOS.org
//

import React, {
  type CSSProperties,
  type KeyboardEvent,
  type MutableRefObject,
  type PointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { useBoardContext } from './BoardContext.ts';
import { cellRect } from './geometry.ts';
import { MIN_TRACK_SIZE, type Tracks, axisSizes, setTrackSize, snapTrackSize, trackSize } from './tracks.ts';

const BOARD_GUIDES_NAME = 'Board.Guides';

/** Narrowest hit area of a guide in px, so a guide stays grabbable when the gap is small. */
const MIN_HIT_SIZE = 8;

/** Keyboard nudge in rem; Shift multiplies it. */
const NUDGE_STEP = 1;
const NUDGE_STEP_LARGE = 4;

type Axis = keyof Tracks;

type BoardGuidesProps = {};

/**
 * Draggable guides in the gutters: dragging the line after track `i` resizes track `i`, and every later track
 * moves with it. Renders nothing when the board is readonly, zoomed out, or has no `onTracksChange`.
 */
const BoardGuides = (_props: BoardGuidesProps) => {
  const { tracks, gap, margin, columns, rows, zoom, onTracksChange } = useBoardContext(BOARD_GUIDES_NAME);
  // One drag at a time, since the board shows one preview.
  const activeDrag = useRef<GuideDrag | null>(null);

  const guides = useMemo(() => {
    if (columns.start === columns.end || rows.start === rows.end) {
      return [];
    }

    const first = cellRect({ x: columns.start, y: rows.start, w: 1, h: 1 }, tracks, gap, margin);
    const last = cellRect({ x: columns.end - 1, y: rows.end - 1, w: 1, h: 1 }, tracks, gap, margin);
    const hit = Math.max(gap, MIN_HIT_SIZE);
    const guides: { axis: Axis; index: number; style: CSSProperties }[] = [];
    for (let x = columns.start; x < columns.end; x++) {
      const rect = cellRect({ x, y: 0, w: 1, h: 1 }, tracks, gap, margin);
      guides.push({
        axis: 'cols',
        index: x,
        style: {
          left: rect.left + rect.width + (gap - hit) / 2,
          top: first.top,
          width: hit,
          height: last.top + last.height - first.top,
        },
      });
    }
    for (let y = rows.start; y < rows.end; y++) {
      const rect = cellRect({ x: 0, y, w: 1, h: 1 }, tracks, gap, margin);
      guides.push({
        axis: 'rows',
        index: y,
        style: {
          left: first.left,
          top: rect.top + rect.height + (gap - hit) / 2,
          width: last.left + last.width - first.left,
          height: hit,
        },
      });
    }

    return guides;
  }, [tracks, gap, margin, columns, rows]);

  if (!onTracksChange || zoom < 1) {
    return null;
  }

  return (
    <div className='dx-cover pointer-events-none'>
      {guides.map(({ axis, index, style }) => (
        <BoardGuide
          key={`${axis}-${index}`}
          axis={axis}
          index={index}
          style={style}
          activeDrag={activeDrag}
          onTracksChange={onTracksChange}
        />
      ))}
    </div>
  );
};

BoardGuides.displayName = BOARD_GUIDES_NAME;

type BoardGuideProps = {
  axis: Axis;
  index: number;
  style: CSSProperties;
  /** The drag in progress on any of the board's guides. */
  activeDrag: MutableRefObject<GuideDrag | null>;
  onTracksChange: (tracks: Tracks) => void;
};

type GuideDrag = {
  pointerId: number;
  /** The track's size (rem) when the drag started. */
  startSize: number;
  startClient: number;
  startScroll: number;
  client: number;
  /** The size (rem) the drag currently shows; undefined until it moves. */
  size?: number;
  onScroll: () => void;
};

/**
 * One guide. A pointer drag previews the new size live and commits once on release; Escape cancels it.
 * The drag position includes the viewport's scroll, so edge auto-scroll keeps resizing while the pointer rests.
 */
const BoardGuide = ({ axis, index, style, activeDrag, onTracksChange }: BoardGuideProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { keyboard, tracksRem, remInPx, viewportRef, onTracksPreview } = useBoardContext(BOARD_GUIDES_NAME);
  const vertical = axis === 'cols';
  const size = trackSize(tracksRem[axis], index);
  const [dragSize, setDragSize] = useState<number>();
  const drag = useRef<GuideDrag | null>(null);

  // A drag resizes its track in the host's latest sizes, which may change while it is open.
  const tracksRef = useRef(tracksRem);
  tracksRef.current = tracksRem;

  const scrollOffset = () => {
    const viewport = viewportRef.current;
    return viewport ? (vertical ? viewport.scrollLeft : viewport.scrollTop) : 0;
  };

  const resize = (tracks: Tracks, nextSize: number): Tracks => ({
    ...tracks,
    [axis]: setTrackSize(tracks[axis], index, nextSize, { min: MIN_TRACK_SIZE }),
  });

  const update = () => {
    const state = drag.current;
    if (!state) {
      return;
    }

    const delta = (state.client - state.startClient + scrollOffset() - state.startScroll) / remInPx;
    const nextSize = snapTrackSize(state.startSize + delta, { targets: axisSizes(tracksRef.current[axis]) });
    state.size = nextSize;
    setDragSize(nextSize);
    onTracksPreview(resize(tracksRef.current, nextSize));
  };

  const finish = (commit: boolean) => {
    const state = drag.current;
    if (!state) {
      return;
    }

    drag.current = null;
    activeDrag.current = null;
    viewportRef.current?.removeEventListener('scroll', state.onScroll);
    setDragSize(undefined);
    onTracksPreview(null);
    if (commit && state.size !== undefined) {
      onTracksChange(resize(tracksRef.current, state.size));
    }
  };

  // Ends a drag left open by an unmount (e.g. the board zooms out mid-drag), so the scroll listener goes too.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => finish(false), []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    // Keeps the press from starting a text selection or a tile drag underneath.
    event.preventDefault();
    event.stopPropagation();
    if (activeDrag.current) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    const client = vertical ? event.clientX : event.clientY;
    const state: GuideDrag = {
      pointerId: event.pointerId,
      startSize: size,
      startClient: client,
      startScroll: scrollOffset(),
      client,
      onScroll: () => update(),
    };
    drag.current = state;
    activeDrag.current = state;
    viewportRef.current?.addEventListener('scroll', state.onScroll);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (state?.pointerId === event.pointerId) {
      state.client = vertical ? event.clientX : event.clientY;
      update();
    }
  };

  /** Only the pointer that started the drag ends it. */
  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) {
      finish(event.type === 'pointerup');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (drag.current) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.releasePointerCapture(drag.current.pointerId);
        finish(false);
      }
      return;
    }

    const [decrease, increase] = vertical ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    const direction = event.key === increase ? 1 : event.key === decrease ? -1 : 0;
    if (direction === 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP;
    onTracksChange(resize(tracksRem, size + direction * step));
  };

  const dragging = dragSize !== undefined;
  return (
    <div
      role='separator'
      // On a board with keys the tiles are the one Tab stop; Shift+Tab goes from a tile to its own guides.
      tabIndex={keyboard ? -1 : 0}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-label={t(vertical ? 'column-guide.label' : 'row-guide.label', { index })}
      aria-valuenow={dragSize ?? size}
      aria-valuemin={MIN_TRACK_SIZE}
      data-axis={axis}
      data-index={index}
      data-dragging={dragging || undefined}
      className={mx(
        'group/guide pointer-events-auto absolute flex touch-none items-center justify-center outline-none',
        vertical ? 'cursor-col-resize' : 'cursor-row-resize',
      )}
      style={style}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onKeyDown={handleKeyDown}
    >
      <span
        className={mx(
          'pointer-events-none rounded-full transition-colors',
          vertical ? 'h-full w-0.5' : 'h-0.5 w-full',
          dragging
            ? 'bg-accent-bg'
            : 'bg-transparent group-hover/guide:bg-accent-bg/50 group-focus-visible/guide:bg-accent-bg',
        )}
      />
    </div>
  );
};

export { BoardGuides };

export type { BoardGuidesProps };
