//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { invariant } from '@dxos/invariant';

/**
 * Track sizes along one axis of an unbounded board, stored sparsely: every track has `size` unless its
 * (signed) index appears in `overrides`. A full list would never end, since the board grows without bound.
 */
export const TrackAxis = Schema.Struct({
  /** Default track size. */
  size: Schema.Number,
  /** Sizes of individual tracks, keyed by the track's signed index. */
  overrides: Schema.optional(Schema.Record(Schema.String, Schema.Number)),
});

export type TrackAxis = Schema.Schema.Type<typeof TrackAxis>;

/** Column and row track sizes (rem when persisted; px once resolved for layout). */
export const Tracks = Schema.Struct({
  cols: TrackAxis,
  rows: TrackAxis,
});

export type Tracks = Schema.Schema.Type<typeof Tracks>;

/** Uniform tracks of the given sizes, with no overrides. */
export const uniformTracks = ({ width, height }: { width: number; height: number }): Tracks => ({
  cols: { size: width },
  rows: { size: height },
});

/** Multiply every size by `factor` (e.g. rem to px). */
export const scaleTracks = (tracks: Tracks, factor: number): Tracks => ({
  cols: scaleAxis(tracks.cols, factor),
  rows: scaleAxis(tracks.rows, factor),
});

const scaleAxis = (axis: TrackAxis, factor: number): TrackAxis => ({
  size: axis.size * factor,
  ...(axis.overrides && {
    overrides: Object.fromEntries(Object.entries(axis.overrides).map(([index, size]) => [index, size * factor])),
  }),
});

/** Size of track `index`. */
export const trackSize = (axis: TrackAxis, index: number): number => axis.overrides?.[String(index)] ?? axis.size;

/**
 * Leading edge of track `index`, measured from the leading edge of track 0 (negative for negative indices).
 * Each track is followed by one `gap`. Cost is linear in the number of overrides, not in `index`.
 */
export const trackOffset = (axis: TrackAxis, index: number, gap: number): number => {
  let offset = index * (axis.size + gap);
  if (axis.overrides) {
    const [low, high, sign] = index >= 0 ? [0, index, 1] : [index, 0, -1];
    for (const [key, size] of Object.entries(axis.overrides)) {
      const overridden = Number(key);
      if (overridden >= low && overridden < high) {
        offset += sign * (size - axis.size);
      }
    }
  }

  return offset;
};

/** Extent of `span` tracks starting at `index`, including the gaps between them but not the trailing gap. */
export const spanSize = (axis: TrackAxis, index: number, span: number, gap: number): number =>
  trackOffset(axis, index + span, gap) - trackOffset(axis, index, gap) - gap;

/** Default distance from one track to the next; the searches below would never end if it were not positive. */
const trackStep = (axis: TrackAxis, gap: number): number => {
  const step = axis.size + gap;
  invariant(step > 0, 'tracks require a default size or a gap');
  return step;
};

/**
 * Index of the track whose extent (the track plus its trailing gap) contains `offset`, measured as for
 * {@link trackOffset}.
 */
export const trackIndexAt = (axis: TrackAxis, offset: number, gap: number): number => {
  let index = Math.floor(offset / trackStep(axis, gap));
  while (offset < trackOffset(axis, index, gap)) {
    index--;
  }
  while (offset >= trackOffset(axis, index + 1, gap)) {
    index++;
  }

  return index;
};

/** Number of whole tracks (at least one) from `index` whose span is closest to `extent`; ties round up. */
export const nearestSpan = (axis: TrackAxis, index: number, extent: number, gap: number): number => {
  trackStep(axis, gap);
  let span = 1;
  while (
    Math.abs(spanSize(axis, index, span + 1, gap) - extent) <= Math.abs(spanSize(axis, index, span, gap) - extent)
  ) {
    span++;
  }

  return span;
};

/** Set track `index` to `size` (at least `min`); an override equal to the default size is dropped. */
export const setTrackSize = (axis: TrackAxis, index: number, size: number, { min = 0 } = {}): TrackAxis => {
  const { [String(index)]: _previous, ...rest } = axis.overrides ?? {};
  const next = Math.max(size, min);
  const overrides = next === axis.size ? rest : { ...rest, [String(index)]: next };
  return Object.keys(overrides).length > 0 ? { size: axis.size, overrides } : { size: axis.size };
};

/** Smallest track size in rem a guide can shrink a track to (grid-layout's 48px minimum at 16px/rem). */
export const MIN_TRACK_SIZE = 3;

/**
 * Snap a dragged track size (rem): pull it to the nearest of `targets` within `distance`, else round it to
 * a whole `step`; never below `min`.
 */
export const snapTrackSize = (
  size: number,
  { step = 1, min = MIN_TRACK_SIZE, targets = [], distance = 0.5 }: SnapTrackSizeOptions = {},
): number => {
  let nearest: number | undefined;
  for (const target of targets) {
    if (
      Math.abs(target - size) <= distance &&
      (nearest === undefined || Math.abs(target - size) < Math.abs(nearest - size))
    ) {
      nearest = target;
    }
  }

  return Math.max(nearest ?? Math.round(size / step) * step, min);
};

export type SnapTrackSizeOptions = {
  /** Size increment when no target is in reach. */
  step?: number;
  min?: number;
  /** Sizes to snap to, e.g. the axis default and the other tracks' sizes. */
  targets?: readonly number[];
  /** Reach of a target. */
  distance?: number;
};

/** The distinct track sizes on an axis (the default and every override), for {@link snapTrackSize}. */
export const axisSizes = (axis: TrackAxis): number[] => [
  ...new Set([axis.size, ...Object.values(axis.overrides ?? {})]),
];
