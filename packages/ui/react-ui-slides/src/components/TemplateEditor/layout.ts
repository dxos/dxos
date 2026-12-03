//
// Copyright 2026 DXOS.org
//

import { type GridPlacement, SHARE_PRECISION } from '../../markdown/index.ts';

/** A track whose size is known without measuring what it holds: a share of what is left, or canvas pixels. */
export type SizedTrack = { readonly unit: 'fr' | 'px'; readonly value: number };

/** A rectangle in the pixels of the canvas. */
export type LayoutRect = { left: number; top: number; width: number; height: number };

/** How near a line a dragged one is taken to it, in screen pixels. */
export const SNAP_DISTANCE = 8;

/** The narrowest a drag leaves a track, in canvas pixels. */
export const MIN_TRACK_SIZE = 48;

const SHARE_TOLERANCE = 1e-3;

const round = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

const shareOf = (tracks: readonly SizedTrack[]): number =>
  sum(tracks.map((track) => (track.unit === 'fr' ? track.value : 0)));

/** How many canvas pixels one share is: what the explicit sizes leave of `total`, divided among the shares. */
const pixelsPerShare = (tracks: readonly SizedTrack[], total: number): number => {
  const shares = shareOf(tracks);
  const fixed = sum(tracks.map((track) => (track.unit === 'px' ? track.value : 0)));
  return shares > 0 ? Math.max(total - fixed, 0) / shares : 0;
};

/** The size of each track along an axis `total` long, as CSS grid sizes `px` and `fr` tracks with no gap. */
export const resolveTracks = (tracks: readonly SizedTrack[], total: number): number[] => {
  const perShare = pixelsPerShare(tracks, total);
  return tracks.map((track) => (track.unit === 'px' ? track.value : track.value * perShare));
};

/** Where each track starts, and where the last ends: one line more than there are tracks. */
export const trackLines = (sizes: readonly number[]): number[] =>
  sizes.reduce((lines, size) => [...lines, lines[lines.length - 1] + size], [0]);

/** The track `position` falls in; a position before the first line or after the last takes the track nearest it. */
export const trackIndexAt = (lines: readonly number[], position: number): number => {
  const next = lines.findIndex((line, index) => index > 0 && position < line);
  return next < 0 ? Math.max(lines.length - 2, 0) : next - 1;
};

/** The line nearest `position`. */
export const nearestLineIndex = (lines: readonly number[], position: number): number =>
  lines.reduce(
    (nearest, line, index) => (Math.abs(line - position) < Math.abs(lines[nearest] - position) ? index : nearest),
    0,
  );

/** The target nearest `value` and no further from it than `distance`; the earlier of two as near. */
export const snapTo = (value: number, targets: readonly number[], distance: number): number | undefined =>
  targets.reduce<number | undefined>(
    (nearest, target) =>
      Math.abs(value - target) <= distance &&
      (nearest === undefined || Math.abs(value - target) < Math.abs(value - nearest))
        ? target
        : nearest,
    undefined,
  );

/**
 * Where the line after track `index` is taken when dragged near: the middle of the two tracks it divides, the middle
 * of the axis, and the mirror of every other line, which is where it makes the two sides of the page the same.
 */
export const lineSnapTargets = (lines: readonly number[], index: number): number[] => {
  const line = index + 1;
  const total = lines[lines.length - 1];
  const mirrors = lines.flatMap((other, at) => (at === line ? [] : [total - other]));
  return [(lines[line - 1] + lines[line + 1]) / 2, total / 2, ...mirrors];
};

/** Shares all written as one when they are the same, as a grid of even tracks is written. */
const normalizeShares = <T extends SizedTrack>(tracks: readonly T[]): T[] => {
  const shares = tracks.flatMap((track) => (track.unit === 'fr' ? [track.value] : []));
  const even = shares.every((share) => Math.abs(share - shares[0]) < SHARE_TOLERANCE);
  return tracks.map((track) => (even && track.unit === 'fr' && track.value !== 1 ? { ...track, value: 1 } : track));
};

/**
 * `tracks` with those named in `sizes` given a size in canvas pixels. Each keeps its unit: a share is rewritten as
 * the shares that size is worth, so every other track keeps the size it had.
 */
export const sizeTracks = <T extends SizedTrack>(
  tracks: readonly T[],
  total: number,
  sizes: ReadonlyMap<number, number>,
): T[] => {
  const perShare = pixelsPerShare(tracks, total);
  return normalizeShares(
    tracks.map((track, index) => {
      const size = sizes.get(index);
      if (size === undefined || !(size >= 0)) {
        return track;
      }
      if (track.unit === 'px') {
        return { ...track, value: Math.round(size) };
      }
      return perShare > 0 ? { ...track, value: round(size / perShare, SHARE_PRECISION) } : track;
    }),
  );
};

/** The line after track `index` put at `position`, by sizing the two tracks it divides. */
export const moveLine = <T extends SizedTrack>(
  tracks: readonly T[],
  total: number,
  index: number,
  position: number,
): T[] => {
  const lines = trackLines(resolveTracks(tracks, total));
  if (index < 0 || index >= tracks.length - 1) {
    return [...tracks];
  }
  return sizeTracks(
    tracks,
    total,
    new Map([
      [index, position - lines[index]],
      [index + 1, lines[index + 2] - position],
    ]),
  );
};

/** The tracks at `indexes` each given the mean of what they had between them, so the others keep their sizes. */
export const evenOutTracks = <T extends SizedTrack>(
  tracks: readonly T[],
  total: number,
  indexes: readonly number[],
): T[] => {
  const picked = [...new Set(indexes)].filter((index) => index >= 0 && index < tracks.length);
  if (picked.length < 2) {
    return [...tracks];
  }
  const sizes = resolveTracks(tracks, total);
  const mean = sum(picked.map((index) => sizes[index])) / picked.length;
  return sizeTracks(tracks, total, new Map(picked.map((index) => [index, mean])));
};

/** The rectangle of tracks from one track to another, whichever way round they are given. */
export const placementBetween = (
  from: { col: number; row: number },
  to: { col: number; row: number },
): GridPlacement => ({
  col: Math.min(from.col, to.col),
  row: Math.min(from.row, to.row),
  colSpan: Math.abs(from.col - to.col) + 1,
  rowSpan: Math.abs(from.row - to.row) + 1,
});

export const placementsOverlap = (a: GridPlacement, b: GridPlacement): boolean =>
  a.col < b.col + b.colSpan && b.col < a.col + a.colSpan && a.row < b.row + b.rowSpan && b.row < a.row + a.rowSpan;

/** The box a placement covers, between the lines of its first and last tracks. */
export const placementRect = (
  cols: readonly number[],
  rows: readonly number[],
  { col, row, colSpan, rowSpan }: GridPlacement,
): LayoutRect => ({
  left: cols[col],
  top: rows[row],
  width: cols[col + colSpan] - cols[col],
  height: rows[row + rowSpan] - rows[row],
});
