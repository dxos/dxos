//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  evenOutTracks,
  lineSnapTargets,
  moveLine,
  nearestLineIndex,
  parseTrackSize,
  placementBetween,
  placementRect,
  placementsOverlap,
  resolveTracks,
  setTrackSize,
  shareStops,
  snapTo,
  snapToGrid,
  trackIndexAt,
  trackLines,
} from './layout.ts';

type Track = { unit: 'fr' | 'px' | 'rem'; value: number; main?: boolean };

const px = (value: number): Track => ({ unit: 'px', value });
const fr = (value: number): Track => ({ unit: 'fr', value });
const rem = (value: number): Track => ({ unit: 'rem', value });

/** A page 160rem wide: a gutter each side of three even columns. */
const PAGE = [rem(10), fr(1), fr(1), fr(1), rem(10)];
const WIDTH = 2560;

/** The same page with two columns either side of a gap. */
const COLUMNS = [rem(10), fr(1), rem(4), fr(1), rem(10)];

describe('layout', () => {
  test('shares divide what the stated sizes leave', ({ expect }) => {
    expect(resolveTracks([rem(10), fr(1), fr(3), px(160)], 1000)).toEqual([160, 170, 510, 160]);
    expect(resolveTracks([px(100), rem(10)], 1000)).toEqual([100, 160]);
    expect(resolveTracks([px(800), fr(1), px(800)], 1000)).toEqual([800, 0, 800]);
  });

  test('lines, and the track or line at a position', ({ expect }) => {
    const lines = trackLines([100, 200, 600, 100]);
    expect(lines).toEqual([0, 100, 300, 900, 1000]);
    expect(trackIndexAt(lines, 0)).toBe(0);
    expect(trackIndexAt(lines, 99)).toBe(0);
    expect(trackIndexAt(lines, 100)).toBe(1);
    expect(trackIndexAt(lines, 950)).toBe(3);
    expect(trackIndexAt(lines, -20)).toBe(0);
    expect(trackIndexAt(lines, 2000)).toBe(3);
    expect(nearestLineIndex(lines, 180)).toBe(1);
    expect(nearestLineIndex(lines, 220)).toBe(2);
    expect(nearestLineIndex(lines, 5000)).toBe(4);
  });

  test('snaps to the nearest target in reach, the earlier of two as near, and to a grid', ({ expect }) => {
    expect(snapTo(104, [100, 200], 8)).toBe(100);
    expect(snapTo(110, [100, 200], 8)).toBeUndefined();
    expect(snapTo(150, [140, 160], 10)).toBe(140);
    expect(snapTo(158, [140, 160], 10)).toBe(160);
    expect(snapToGrid(706.67, 16)).toBe(704);
    expect(snapToGrid(712, 16)).toBe(720);
    expect(snapToGrid(706.67, 0)).toBe(706.67);
  });

  test('a line snaps to the middle of its tracks, the middle of the axis and the mirror of the other lines', ({
    expect,
  }) => {
    // The line after the third track of [0, 100, 300, 900, 1000] stands at 900.
    expect(lineSnapTargets([0, 100, 300, 900, 1000], 2)).toEqual([650, 500, 1000, 900, 700, 0]);
  });

  test('a share that is dragged becomes a size, and the other shares give way', ({ expect }) => {
    const lineOf = (tracks: Track[], total: number, index: number) =>
      trackLines(resolveTracks(tracks, total))[index + 1];
    // Two columns a gap divides: the column is a size, the gap moves along, and the other column gives way.
    const wider = moveLine(COLUMNS, WIDTH, 1, 1440);
    expect(wider).toEqual(COLUMNS.with(1, rem(80)));
    expect(resolveTracks(wider, WIDTH)).toEqual([160, 1280, 64, 896, 160]);
    // On a grid the size is a line of it.
    expect(moveLine(COLUMNS, WIDTH, 1, 1435, { grid: 16 })).toEqual(COLUMNS.with(1, rem(80)));
    // Shares on both sides give way together, so the line still lands where it is put.
    const middle = moveLine(PAGE, WIDTH, 2, 1800);
    expect(middle).toEqual(PAGE.with(2, rem(65)));
    expect(lineOf(middle, WIDTH, 2)).toBe(1800);
    // Never narrower than the least a track may be, nor so wide that another share is.
    expect(moveLine(COLUMNS, WIDTH, 1, 0)).toEqual(COLUMNS.with(1, rem(3)));
    expect(resolveTracks(moveLine(COLUMNS, WIDTH, 1, 5000), WIDTH)[3]).toBe(48);
    expect(moveLine(PAGE, WIDTH, 4, 100)).toEqual(PAGE);
  });

  test('on the line that half shares give, a track is those shares', ({ expect }) => {
    const share = 0.5;
    // Two columns a gap divides: the lines where the first is 1 and 1.5 shares, either side of 1400.
    const stops = shareStops(COLUMNS, WIDTH, 1, 1400);
    expect(stops.map(Math.round)).toEqual([1248, 1466]);
    expect(shareStops(COLUMNS, WIDTH, 1, 0).map(Math.round)).toEqual([885, 1248]);
    expect(moveLine(COLUMNS, WIDTH, 1, stops[1], { share })).toEqual(COLUMNS.with(1, fr(1.5)));
    expect(moveLine(COLUMNS, WIDTH, 1, stops[0], { share })).toEqual(COLUMNS);
    // Off such a line it is a size, and with no step said it is never a share.
    expect(moveLine(COLUMNS, WIDTH, 1, stops[1] - 8, { share })).toEqual(COLUMNS.with(1, rem(81.1)));
    expect(moveLine(COLUMNS, WIDTH, 1, stops[1])).toEqual(COLUMNS.with(1, rem(81.6)));
    // A column a drag left as a size is a share again on such a line, where it may be one; a gutter never is.
    const sized = COLUMNS.with(1, rem(80));
    const main = (track: Track) => track.value !== 4 && track.value !== 10;
    expect(shareStops(sized, WIDTH, 1, 1400)).toEqual([]);
    expect(shareStops(sized, WIDTH, 1, 1400, { shareable: main }).map(Math.round)).toEqual([1248, 1466]);
    expect(moveLine(sized, WIDTH, 1, 1248, { share, shareable: main })).toEqual(COLUMNS);
    expect(moveLine(sized, WIDTH, 1, 1248, { share })).toEqual(COLUMNS.with(1, rem(68)));
    expect(shareStops(COLUMNS, WIDTH, 2, 1400, { shareable: main })).toEqual([]);
    // No share follows the last column, so its line has no such stop.
    expect(shareStops(COLUMNS, WIDTH, 3, 2300)).toEqual([]);
  });

  test('a line sizes the stated size before it, and the shares give way together', ({ expect }) => {
    expect(moveLine(PAGE, WIDTH, 0, 256)).toEqual([rem(16), fr(1), fr(1), fr(1), rem(10)]);
    // A share before the line moves it too: the line still lands where it is put, and the columns stay even.
    const gap = moveLine([fr(1), rem(10), fr(1)], 1000, 1, 700);
    expect(gap).toEqual([fr(1), rem(25), fr(1)]);
    expect(trackLines(resolveTracks(gap, 1000))).toEqual([0, 300, 700, 1000]);
    // A stated size after it keeps its size and moves along.
    const header = moveLine([rem(4), rem(8), rem(2), fr(1), rem(4)], 1440, 1, 256);
    expect(header).toEqual([rem(4), rem(12), rem(2), fr(1), rem(4)]);
    // On a grid it is the size that is put on it, where shares before the line leave the two apart.
    const uneven = [fr(1.5), rem(4), fr(1)];
    expect(moveLine(uneven, 1000, 1, 700)[1]).toEqual(rem(15.625));
    expect(moveLine(uneven, 1000, 1, 700, { grid: 16 })[1]).toEqual(rem(16));
    // A stated size goes down to one step of the grid, as a gutter does; a share is left the least a track may be.
    expect(moveLine(PAGE, WIDTH, 0, 5)).toEqual([rem(0.3125), fr(1), fr(1), fr(1), rem(10)]);
    expect(moveLine(PAGE, WIDTH, 0, 5, { grid: 16 })).toEqual(PAGE.with(0, rem(1)));
    expect(moveLine([fr(1), rem(2), fr(1)], 1000, 1, 400, { grid: 16 })).toEqual([fr(1), rem(1), fr(1)]);
    expect(resolveTracks(moveLine(PAGE, WIDTH, 0, 5000), WIDTH)[1]).toBe(48);
  });

  test('with no share after a line the track after it changes, and with none at all the two trade', ({ expect }) => {
    expect(moveLine(PAGE, WIDTH, 3, 2304)).toEqual([rem(10), fr(1), fr(1), fr(1), rem(16)]);
    // A footer above the bottom margin keeps its size and moves along.
    expect(moveLine([rem(4), fr(1), rem(6), rem(4)], 1440, 2, 1344)).toEqual([rem(4), fr(1), rem(6), rem(6)]);
    expect(moveLine([rem(10), rem(20)], 480, 0, 240)).toEqual([rem(15), rem(15)]);
  });

  test('a size is read as a ruler writes one', ({ expect }) => {
    expect(parseTrackSize('2fr')).toEqual(fr(2));
    expect(parseTrackSize(' 20 REM ')).toEqual(rem(20));
    expect(parseTrackSize('320px')).toEqual(px(320));
    expect(parseTrackSize('.5fr')).toEqual(fr(0.5));
    // A number alone is in the unit the track already has.
    expect(parseTrackSize('3', 'fr')).toEqual(fr(3));
    expect(parseTrackSize('12')).toEqual(rem(12));
    for (const text of ['', 'wide', '0fr', '-2rem', '2em', '1fr 2fr', 'auto']) {
      expect(parseTrackSize(text)).toBeUndefined();
    }
  });

  test('a track is given a size, and the shares take what is left', ({ expect }) => {
    // Two columns either side of a gap: the ratio of the two is a size typed for one.
    const columns = [rem(10), fr(1), rem(4), fr(1), rem(10)];
    expect(setTrackSize(columns, WIDTH, 1, fr(2))).toEqual([rem(10), fr(2), rem(4), fr(1), rem(10)]);
    expect(setTrackSize(columns, WIDTH, 2, rem(8))).toEqual([rem(10), fr(1), rem(8), fr(1), rem(10)]);
    const stated = setTrackSize(columns, WIDTH, 1, rem(40));
    expect(stated).toEqual([rem(10), rem(40), rem(4), fr(1), rem(10)]);
    expect(resolveTracks(stated, WIDTH)).toEqual([160, 640, 64, 1536, 160]);

    // With no share left the next main track takes the rest, so the tracks still fill the page.
    const main = (track: Track) => track.main === true;
    const fixed = [rem(10), { ...rem(40), main: true }, rem(4), { ...rem(96), main: true }, rem(10)];
    expect(setTrackSize(fixed, WIDTH, 1, rem(30), { shareable: main })).toEqual([
      rem(10),
      { ...rem(30), main: true },
      rem(4),
      { ...fr(1), main: true },
      rem(10),
    ]);
    // The last main track gives the rest to the one before it.
    expect(setTrackSize(fixed, WIDTH, 3, rem(50), { shareable: main })[1]).toEqual({ ...fr(1), main: true });

    // Unchanged: the size it has, no track to take the rest, and a share left too narrow.
    expect(setTrackSize(columns, WIDTH, 1, fr(1))).toEqual(columns);
    expect(setTrackSize(fixed, WIDTH, 1, rem(30))).toEqual(fixed);
    expect(setTrackSize(columns, WIDTH, 2, rem(135))).toEqual(columns);
    expect(setTrackSize(columns, WIDTH, 9, rem(1))).toEqual(columns);
  });

  test('tracks are made even among themselves', ({ expect }) => {
    const sized = [rem(10), rem(34), rem(59), rem(47), rem(10)];
    const main = (track: Track) => track.value !== 10;
    expect(evenOutTracks(sized, WIDTH, [1, 2])).toEqual([rem(10), rem(46.5), rem(46.5), rem(47), rem(10)]);
    expect(evenOutTracks([rem(6), fr(1), fr(1), fr(1), rem(14)], WIDTH, [0, 4])).toEqual(PAGE);
    // A share is left to take the difference: the two are sizes, on the grid where there is one.
    expect(evenOutTracks([fr(0.5), fr(1), fr(1)], 1000, [0, 1])).toEqual([rem(18.75), rem(18.75), fr(1)]);
    expect(evenOutTracks([fr(0.5), fr(1), fr(1)], 1000, [0, 1], { grid: 16 })).toEqual([rem(19), rem(19), fr(1)]);
    // No share is left: those that were shares, or may be, are one share each.
    expect(evenOutTracks([fr(1), fr(2), fr(3)], 600, [0, 1, 2])).toEqual([fr(1), fr(1), fr(1)]);
    expect(evenOutTracks([rem(10), rem(80), rem(4), fr(1), rem(10)], WIDTH, [1, 3], { shareable: main })).toEqual(
      COLUMNS,
    );
    expect(evenOutTracks(sized, WIDTH, [1, 2, 3], { shareable: main })).toEqual(PAGE);
    // Tracks that may be shares are not made so while one of them is left out.
    expect(evenOutTracks(sized, WIDTH, [1, 2], { shareable: main })).toEqual([
      rem(10),
      rem(46.5),
      rem(46.5),
      rem(47),
      rem(10),
    ]);
    expect(evenOutTracks(sized, WIDTH, [2])).toEqual(sized);
  });

  test('placements', ({ expect }) => {
    expect(placementBetween({ col: 3, row: 2 }, { col: 1, row: 2 })).toEqual({
      col: 1,
      row: 2,
      colSpan: 3,
      rowSpan: 1,
    });
    const a = { col: 0, row: 0, colSpan: 2, rowSpan: 2 };
    expect(placementsOverlap(a, { col: 1, row: 1, colSpan: 1, rowSpan: 1 })).toBe(true);
    expect(placementsOverlap(a, { col: 2, row: 0, colSpan: 1, rowSpan: 2 })).toBe(false);
    expect(placementRect([0, 100, 300, 900], [0, 50, 150], { col: 1, row: 0, colSpan: 2, rowSpan: 2 })).toEqual({
      left: 100,
      top: 0,
      width: 800,
      height: 150,
    });
  });
});
