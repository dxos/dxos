//
// Copyright 2026 DXOS.org
//

import { type GridTrack, evenGridTracks } from '@dxos/react-ui-grid-layout/model';

/** The widest grid, and the furthest a cell may span: a slide holds no more legibly. */
export const MAX_TRACKS = 12;

const COUNT = /^\d+$/;
const SIZED = /^(\d*\.?\d+)(fr|rem|px)$/;

const parseTrack = (value: string): GridTrack | undefined => {
  if (value === 'auto') {
    return { unit: 'auto', value: 0 };
  }
  const sized = SIZED.exec(value);
  const size = sized ? Number(sized[1]) : 0;
  if (!sized || !(size > 0)) {
    return undefined;
  }
  return sized[2] === 'fr'
    ? { unit: 'fr', value: size }
    : sized[2] === 'rem'
      ? { unit: 'rem', value: size }
      : { unit: 'px', value: size };
};

/**
 * The tracks a `<Grid>`'s `cols` or `rows` attribute states, as the tracks of any grid: a count of even tracks (`3`),
 * or a list sizing each (`2fr 1fr auto 10rem 640px`). `undefined` when the value is neither, or states more tracks
 * than a slide holds.
 */
export const parseTracks = (value: string): GridTrack[] | undefined => {
  const trimmed = value.trim();
  if (COUNT.test(trimmed)) {
    const count = Number(trimmed);
    return count >= 1 && count <= MAX_TRACKS ? evenGridTracks(count) : undefined;
  }
  const tracks = trimmed.split(/\s+/).flatMap((written) => {
    const track = parseTrack(written);
    return track ? [track] : [];
  });
  return tracks.length === 0 || tracks.length > MAX_TRACKS || tracks.length !== trimmed.split(/\s+/).length
    ? undefined
    : tracks;
};

const isEven = (track: GridTrack): boolean => track.unit === 'fr' && track.value === 1;

/** Tracks as an attribute value: the count when they are all even, as a grid with no sizes is written. */
export const formatTracks = (tracks: readonly GridTrack[]): string =>
  tracks.every(isEven)
    ? String(tracks.length)
    : tracks.map(({ unit, value }) => (unit === 'auto' ? 'auto' : `${value}${unit}`)).join(' ');
