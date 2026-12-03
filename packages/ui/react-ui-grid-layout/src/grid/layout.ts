//
// Copyright 2026 DXOS.org
//

/** An axis of a grid: its columns or its rows. */
export type GridAxis = 'cols' | 'rows';

/** The rectangle of tracks something covers: where it starts on each axis and how many tracks it takes. */
export type Placement = { col: number; row: number; colSpan: number; rowSpan: number };

/**
 * A track: a share (`fr`) of what the sized tracks leave, a size in pixels (`px`) or in `rem`, or the size of what it
 * holds (`auto`), which is laid out as one share wherever sizes must be known without drawing.
 */
export type SizedTrack = { readonly unit: 'fr' | 'px' | 'rem' | 'auto'; readonly value: number };

/** A rectangle in the pixels of the canvas. */
export type LayoutRect = { left: number; top: number; width: number; height: number };

/** How many pixels one `rem` is where the caller does not say: what CSS makes it by default. */
export const REM_SIZE = 16;

/** How near a line a dragged one is taken to it, in screen pixels. */
export const SNAP_DISTANCE = 8;

/** The narrowest a drag leaves a track, in canvas pixels. */
export const MIN_TRACK_SIZE = 48;

/** How far apart the shares are that a dragged track in `fr` is given, so a ruler never reads an odd fraction. */
export const SHARE_STEP = 0.5;

/** How many steps a guide is moved by a key held with Shift: of a stated size, and of a share. */
const COARSE_STEPS = { stated: 10, share: 2 } as const;

/** How many decimal places a size in `rem` is written to. */
const SIZE_PRECISION = 4;

/** How far a track may be from the size its share gives it and still be written as that share, in canvas pixels. */
const SIZE_TOLERANCE = 0.5;

const round = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

const clamp = (value: number, least: number, most: number): number => Math.min(Math.max(value, least), most);

const isShare = (track: SizedTrack): boolean => track.unit === 'fr' || track.unit === 'auto';

/** How many shares a track takes: an `auto` track takes one. */
const sharesOf = (track: SizedTrack): number => (track.unit === 'fr' ? track.value : track.unit === 'auto' ? 1 : 0);

const shareOf = (tracks: readonly SizedTrack[]): number => sum(tracks.map(sharesOf));

/** The size a track states for itself; none for a share. */
const statedSize = (track: SizedTrack, rem: number): number => {
  switch (track.unit) {
    case 'px':
      return track.value;
    case 'rem':
      return track.value * rem;
    case 'fr':
    case 'auto':
      return 0;
  }
};

/** The size of each track along an axis `total` long, as CSS grid sizes them with no gap; a `rem` is `rem` pixels. */
export const resolveTracks = (tracks: readonly SizedTrack[], total: number, rem = REM_SIZE): number[] => {
  const shares = shareOf(tracks);
  const perShare = shares > 0 ? Math.max(total - sum(tracks.map((track) => statedSize(track, rem))), 0) / shares : 0;
  return tracks.map((track) => (isShare(track) ? sharesOf(track) * perShare : statedSize(track, rem)));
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

/** `value` on the nearest line of a grid `step` apart; as it is when there is no grid. */
export const snapToGrid = (value: number, step: number): number => (step > 0 ? Math.round(value / step) * step : value);

/**
 * Where the line after track `index` is taken when dragged near: the middle of the two tracks it divides, the middle
 * of the axis, and the mirror of every other line, which is where it makes the two sides of the page the same.
 */
export const lineSnapTargets = (lines: readonly number[], index: number): number[] => {
  const line = index + 1;
  const total = lines[lines.length - 1];
  const [from, to] = [lines[line - 1], lines[line + 1]];
  const mirrors = lines.flatMap((other, at) => (at === line ? [] : [total - other]));
  return [(from + to) / 2, total / 2, ...mirrors];
};

/** A track stating `size` for itself: in the pixels it was stated in, else in `rem`. */
const sizedTrack = <T extends SizedTrack>(track: T, size: number, rem: number): T =>
  track.unit === 'px'
    ? { ...track, value: Math.round(size) }
    : { ...track, unit: 'rem', value: round(size / rem, SIZE_PRECISION) };

export type MoveLineOptions = {
  /** How many pixels a `rem` is. */
  rem?: number;
  /** How far apart the sizes are that a stated track is given, in pixels; any size where it is not said. */
  grid?: number;
  /** How far apart the shares are that a track in `fr` is given; any number of shares where it is not said. */
  share?: number;
  /** The least a share is left, in canvas pixels; a stated size goes down to one step of `grid`. */
  min?: number;
};

/**
 * The line after track `index` put at `position`, by the size of the track before it alone: a stated size changes,
 * a share takes more or fewer shares, and every other track is left as it is written, so the shares give way in
 * proportion, as shares do. With `share`, the track takes the multiple of it whose line is nearest `position`, so
 * the line stands where those shares put it. With no share after the line nothing there can give way, and the track
 * after the line is the one that changes; with no share at all the two tracks the line divides trade.
 */
export const moveLine = <T extends SizedTrack>(
  tracks: readonly T[],
  total: number,
  index: number,
  position: number,
  { min = MIN_TRACK_SIZE, rem = REM_SIZE, grid = 0, share = 0 }: MoveLineOptions = {},
): T[] => {
  if (index < 0 || index >= tracks.length - 1) {
    return [...tracks];
  }
  const sizes = resolveTracks(tracks, total, rem);
  const lines = trackLines(sizes);
  const shares = shareOf(tracks);
  const sharesBefore = shareOf(tracks.slice(0, index + 1));
  const space = sum(sizes.filter((_, at) => isShare(tracks[at])));
  // A stated size is a gutter as often as a column, so it goes down to one step, and is never made to grow.
  const floor = (at: number) => Math.min(min, sizes[at], Math.max(grid, 1));

  if (shares === 0) {
    const [least, most] = [lines[index] + floor(index), lines[index + 2] - floor(index + 1)];
    if (least > most) {
      return [...tracks];
    }
    const placed = clamp(position, least, most);
    return tracks.map((other, at) =>
      at === index
        ? sizedTrack(other, placed - lines[index], rem)
        : at === index + 1
          ? sizedTrack(other, lines[index + 2] - placed, rem)
          : other,
    );
  }

  const sized = sharesBefore < shares ? index : index + 1;
  const track = tracks[sized];
  if (isShare(track)) {
    // What the line has of the shared space before it, were the track to take `value` shares.
    const others = shares - sharesOf(track);
    const before = sharesBefore - sharesOf(track);
    const stated = sum(sizes.slice(0, index + 1).filter((_, at) => !isShare(tracks[at])));
    const part = (position - stated) / space;
    const least = Math.min(...tracks.flatMap((other, at) => (at !== sized && isShare(other) ? [sharesOf(other)] : [])));
    // No narrower than a track may be, and no wider than leaves the narrowest other share that much.
    const [fewest, most] = [(min * others) / (space - min), (least * space) / min - others];
    if (!(space > min && fewest <= most)) {
      return [...tracks];
    }
    const free = part < 1 ? clamp((part * others - before) / (1 - part), fewest, most) : most;
    const stepped = (): number => {
      const [low, high] = [Math.ceil(fewest / share) * share, Math.floor(most / share) * share];
      if (low > high) {
        return sharesOf(track);
      }
      const under = clamp(Math.floor(free / share) * share, low, high);
      const over = clamp(under + share, low, high);
      // Shares are not even steps of the line, so the nearer line is chosen, not the nearer number.
      const off = (value: number) => Math.abs(shareLineAt(tracks, sizes, sized, value) - position);
      return off(over) < off(under) ? over : under;
    };
    const value = share > 0 ? stepped() : free;
    return tracks.map((other, at) =>
      at === sized ? { ...other, unit: 'fr', value: round(value, SIZE_PRECISION) } : other,
    );
  }

  const least = Math.min(...tracks.flatMap((other) => (isShare(other) ? [sharesOf(other)] : [])));
  // The shares before the line move it too, so the stated size changes by more than the line is dragged.
  const moved = position - lines[index + 1];
  const change = sized === index ? moved / (1 - sharesBefore / shares) : (-moved * shares) / sharesBefore;
  const [shrink, grow] = [floor(sized) - sizes[sized], space - (min * shares) / least];
  if (shrink > grow) {
    return [...tracks];
  }
  // Shares before the line make the size no whole step of the grid though the line is on it; the size is what is read.
  const size = sizes[sized] + clamp(change, shrink, grow);
  const placed = clamp(snapToGrid(size, grid), sizes[sized] + shrink, sizes[sized] + grow);
  return tracks.map((other, at) => (at === sized ? sizedTrack(other, placed, rem) : other));
};

/** Where the line after the share at `index` stands were that track to take `value` shares. */
const shareLineAt = (tracks: readonly SizedTrack[], sizes: readonly number[], index: number, value: number): number => {
  const space = sum(sizes.filter((_, at) => isShare(tracks[at])));
  const stated = sum(sizes.slice(0, index + 1).filter((_, at) => !isShare(tracks[at])));
  const others = shareOf(tracks) - sharesOf(tracks[index]);
  const before = shareOf(tracks.slice(0, index));
  return stated + (space * (before + value)) / (others + value);
};

export type StepLineOptions = MoveLineOptions & {
  /** A larger step: ten of a stated size, and a whole share. */
  coarse?: boolean;
};

/**
 * The line after track `index` moved one step forwards (`direction` of 1) or back (-1), as a key moves it. A share
 * before it takes `share` more or fewer shares, since no nearer line is one it can stand on; a stated size is moved
 * `grid`, or one `rem` where there is none.
 */
export const stepLine = <T extends SizedTrack>(
  tracks: readonly T[],
  total: number,
  index: number,
  direction: number,
  { coarse = false, ...options }: StepLineOptions = {},
): T[] => {
  const { rem = REM_SIZE, grid = 0, share = SHARE_STEP } = options;
  const track = tracks[index];
  if (!track || index >= tracks.length - 1) {
    return [...tracks];
  }
  const sizes = resolveTracks(tracks, total, rem);
  const shared = share > 0 && isShare(track) && tracks.slice(index + 1).some(isShare);
  const position = shared
    ? shareLineAt(
        tracks,
        sizes,
        index,
        Math.max(sharesOf(track) + direction * share * (coarse ? COARSE_STEPS.share : 1), 0),
      )
    : trackLines(sizes)[index + 1] + direction * (grid > 0 ? grid : rem) * (coarse ? COARSE_STEPS.stated : 1);
  return moveLine(tracks, total, index, position, { ...options, share });
};

/** The size a track states for itself, as a ruler writes it: `2fr`, `20rem`, `320px`. */
export type TrackSize = { readonly unit: 'fr' | 'px' | 'rem'; readonly value: number };

const WRITTEN_SIZE = /^(\d*\.?\d+)\s*([a-z]*)$/;

const WRITTEN_UNITS: Readonly<Record<string, TrackSize['unit']>> = { fr: 'fr', px: 'px', rem: 'rem' };

/**
 * A size as a ruler writes one (`2fr`, `20rem`, `320px`); a number alone is in `unit`. `undefined` for anything else,
 * and for a size of nothing.
 */
export const parseTrackSize = (text: string, unit: TrackSize['unit'] = 'rem'): TrackSize | undefined => {
  const written = WRITTEN_SIZE.exec(text.trim().toLowerCase());
  const value = written ? round(Number(written[1]), SIZE_PRECISION) : 0;
  const stated = written?.[2] ? WRITTEN_UNITS[written[2]] : unit;
  return stated && value > 0 ? { unit: stated, value } : undefined;
};

export type SetTrackSizeOptions<T> = {
  /** How many pixels a `rem` is. */
  rem?: number;
  /** Which tracks may take what is left where no share does; by default none. */
  shareable?: (track: T) => boolean;
  /** The least a share is left, in canvas pixels. */
  min?: number;
};

/**
 * Track `index` given `size`. The shares give way to a stated size, as shares do. Where the change leaves no share
 * to take what is left, the nearest track after it that may share the space (else the nearest before it) becomes one
 * share, so the tracks still fill the axis. Unchanged where no track can take what is left, or a share would be left
 * narrower than the least a track may be.
 */
export const setTrackSize = <T extends SizedTrack>(
  tracks: readonly T[],
  total: number,
  index: number,
  size: TrackSize,
  { rem = REM_SIZE, min = MIN_TRACK_SIZE, shareable = isShare }: SetTrackSizeOptions<T> = {},
): T[] => {
  const track = tracks[index];
  if (!track || !(size.value > 0) || (track.unit === size.unit && track.value === size.value)) {
    return [...tracks];
  }
  const sized = tracks.map((other, at) => (at === index ? { ...other, unit: size.unit, value: size.value } : other));
  const order = tracks.map((_, at) => at);
  const spare = sized.some(isShare)
    ? undefined
    : [...order.slice(index + 1), ...order.slice(0, index).reverse()].find((at) => shareable(tracks[at]));
  const next = sized.map((other, at) => (at === spare ? { ...other, unit: 'fr' as const, value: 1 } : other));
  const sizes = resolveTracks(next, total, rem);
  const filled = Math.abs(sum(sizes) - total) < SIZE_TOLERANCE;
  const wide = next.every((other, at) => !isShare(other) || sizes[at] >= min);
  return filled && wide ? next : [...tracks];
};

/**
 * The tracks at `indexes` made the same size, with what they had between them, so the others keep their sizes. Each
 * keeps its unit: shares take the same number of shares, and stated sizes the same size. Shares that are then all
 * the shares there are, and all alike, are one share each.
 */
export const evenOutTracks = <T extends SizedTrack>(
  tracks: readonly T[],
  total: number,
  indexes: readonly number[],
  { rem = REM_SIZE }: Pick<MoveLineOptions, 'rem'> = {},
): T[] => {
  const picked = [...new Set(indexes)].filter((index) => index >= 0 && index < tracks.length);
  if (picked.length < 2) {
    return [...tracks];
  }
  const sizes = resolveTracks(tracks, total, rem);
  const mean = sum(picked.map((index) => sizes[index])) / picked.length;
  const flexible = picked.filter((index) => isShare(tracks[index]));
  const others = shareOf(tracks) - shareOf(flexible.map((index) => tracks[index]));
  // What the shares divide once the picked stated sizes are the mean.
  const space = total - sum(tracks.map((track, at) => (isShare(track) ? 0 : picked.includes(at) ? mean : sizes[at])));
  const each = others > 0 ? (mean * others) / (space - flexible.length * mean) : 1;
  if (!(each > 0 && Number.isFinite(each))) {
    return [...tracks];
  }
  const value = round(each, SIZE_PRECISION);
  const evened = tracks.map((track, at) => {
    if (!picked.includes(at)) {
      return track;
    }
    return isShare(track) ? { ...track, unit: 'fr', value } : sizedTrack(track, mean, rem);
  });
  // Shares that are all alike say so plainly: one each.
  const alike = flexible.length > 0 && evened.every((track) => !isShare(track) || sharesOf(track) === value);
  return alike ? evened.map((track) => (isShare(track) ? { ...track, value: 1 } : track)) : evened;
};

export const sameTracks = (a: readonly SizedTrack[], b: readonly SizedTrack[]): boolean =>
  a.length === b.length && a.every((track, index) => track.unit === b[index].unit && track.value === b[index].value);

/** The rectangle of tracks from one track to another, whichever way round they are given. */
export const placementBetween = (from: { col: number; row: number }, to: { col: number; row: number }): Placement => ({
  col: Math.min(from.col, to.col),
  row: Math.min(from.row, to.row),
  colSpan: Math.abs(from.col - to.col) + 1,
  rowSpan: Math.abs(from.row - to.row) + 1,
});

export const placementsOverlap = (a: Placement, b: Placement): boolean =>
  a.col < b.col + b.colSpan && b.col < a.col + a.colSpan && a.row < b.row + b.rowSpan && b.row < a.row + a.rowSpan;

/** The box a placement covers, between the lines of its first and last tracks. */
export const placementRect = (
  cols: readonly number[],
  rows: readonly number[],
  { col, row, colSpan, rowSpan }: Placement,
): LayoutRect => ({
  left: cols[col],
  top: rows[row],
  width: cols[col + colSpan] - cols[col],
  height: rows[row + rowSpan] - rows[row],
});
