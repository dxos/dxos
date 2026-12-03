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
  snapTo,
  snapToGrid,
  stepLine,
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

  test('a share is given half a share at a time, the multiple whose line is nearest', ({ expect }) => {
    const share = 0.5;
    const lineOf = (tracks: Track[]) => Math.round(trackLines(resolveTracks(tracks, WIDTH))[2]);
    // Two columns a gap divides: lines stand where 0.5, 1, 1.5 and 2 shares put them, and nowhere between.
    expect([0.5, 1, 1.5, 2].map((value) => lineOf(COLUMNS.with(1, fr(value))))).toEqual([885, 1248, 1466, 1611]);
    expect(moveLine(COLUMNS, WIDTH, 1, 1440, { share })).toEqual(COLUMNS.with(1, fr(1.5)));
    expect(moveLine(COLUMNS, WIDTH, 1, 1340, { share })).toEqual(COLUMNS);
    expect(moveLine(COLUMNS, WIDTH, 1, 1600, { share })).toEqual(COLUMNS.with(1, fr(2)));
    // The nearer line is taken, not the nearer number: 1070 is nearer the line of 1 share than of 0.5.
    expect(moveLine(COLUMNS, WIDTH, 1, 1070, { share })).toEqual(COLUMNS);
    expect(moveLine(COLUMNS, WIDTH, 1, 1060, { share })).toEqual(COLUMNS.with(1, fr(0.5)));
    // A share that is on no step is put on one, and one never goes below a step.
    expect(moveLine(COLUMNS.with(1, fr(1.566)), WIDTH, 1, 1440, { share })).toEqual(COLUMNS.with(1, fr(1.5)));
    expect(moveLine(COLUMNS, WIDTH, 1, 0, { share })).toEqual(COLUMNS.with(1, fr(0.5)));
    // A stated size is not a share: it takes the grid, as before.
    expect(moveLine(COLUMNS, WIDTH, 0, 197, { share, grid: 16 })).toEqual(COLUMNS.with(0, rem(12)));
  });

  test('a key moves a line a step: half a share, or a line of the grid', ({ expect }) => {
    expect(stepLine(COLUMNS, WIDTH, 1, 1)).toEqual(COLUMNS.with(1, fr(1.5)));
    expect(stepLine(COLUMNS, WIDTH, 1, -1)).toEqual(COLUMNS.with(1, fr(0.5)));
    expect(stepLine(COLUMNS, WIDTH, 1, 1, { coarse: true })).toEqual(COLUMNS.with(1, fr(2)));
    // Never to no share at all.
    expect(stepLine(COLUMNS.with(1, fr(0.5)), WIDTH, 1, -1)).toEqual(COLUMNS.with(1, fr(0.5)));
    // A stated size moves a rem, a line of the grid where there is one, and ten with Shift.
    expect(stepLine(COLUMNS, WIDTH, 0, 1)).toEqual(COLUMNS.with(0, rem(11)));
    expect(stepLine(COLUMNS, WIDTH, 0, -1, { grid: 32 })).toEqual(COLUMNS.with(0, rem(8)));
    expect(stepLine(COLUMNS, WIDTH, 0, 1, { coarse: true })).toEqual(COLUMNS.with(0, rem(20)));
    // With no share after it the last column's line sizes the gutter after it.
    expect(stepLine(COLUMNS, WIDTH, 3, 1)).toEqual(COLUMNS.with(4, rem(9)));
    expect(stepLine(COLUMNS, WIDTH, 4, 1)).toEqual(COLUMNS);
  });

  test('a line sizes the share before it, and every other track is left as it is written', ({ expect }) => {
    const lineOf = (tracks: Track[], total: number, index: number) =>
      trackLines(resolveTracks(tracks, total))[index + 1];
    // Two columns a gap divides: the column grows, the gap moves along, and the other column gives way.
    const wider = moveLine(COLUMNS, WIDTH, 1, 1440);
    expect(wider).toEqual([rem(10), fr(1.4286), rem(4), fr(1), rem(10)]);
    expect(resolveTracks(wider, WIDTH).map(Math.round)).toEqual([160, 1280, 64, 896, 160]);
    // Shares on both sides give way together, so the line still lands where it is put.
    const middle = moveLine(PAGE, WIDTH, 2, 1800);
    expect(middle).toEqual([rem(10), fr(1), fr(1.7333), fr(1), rem(10)]);
    expect(lineOf(middle, WIDTH, 2)).toBeCloseTo(1800, 0);
    expect(moveLine(PAGE, WIDTH, 1, 1280)).toEqual([rem(10), fr(2), fr(1), fr(1), rem(10)]);
    expect(moveLine(PAGE, WIDTH, 1, 608)).toEqual([rem(10), fr(0.5), fr(1), fr(1), rem(10)]);
    // Never narrower than the least a track may be, nor so wide that another share is.
    expect(resolveTracks(moveLine(COLUMNS, WIDTH, 1, 0), WIDTH)[1]).toBeCloseTo(48, 0);
    expect(resolveTracks(moveLine(COLUMNS, WIDTH, 1, 5000), WIDTH)[3]).toBeCloseTo(48, 0);
    expect(moveLine(PAGE, WIDTH, 4, 100)).toEqual(PAGE);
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

  test('tracks are made even among themselves, each in the unit it has', ({ expect }) => {
    const sized = [rem(10), rem(34), rem(59), rem(47), rem(10)];
    expect(evenOutTracks(sized, WIDTH, [1, 2])).toEqual([rem(10), rem(46.5), rem(46.5), rem(47), rem(10)]);
    expect(evenOutTracks([rem(6), fr(1), fr(1), fr(1), rem(14)], WIDTH, [0, 4])).toEqual(PAGE);
    // Shares stay shares, and the share between two that are not neighbours keeps its size.
    expect(evenOutTracks([fr(1), fr(2), fr(3)], 600, [0, 2])).toEqual([fr(1), fr(1), fr(1)]);
    expect(evenOutTracks([fr(1), fr(3), fr(4)], 800, [0, 1])).toEqual([fr(2), fr(2), fr(4)]);
    // A stated size and a share: each keeps its unit, and the other share gives way.
    const mixed = evenOutTracks(COLUMNS, WIDTH, [0, 1]);
    expect(mixed).toEqual([rem(39), fr(0.5735), rem(4), fr(1), rem(10)]);
    expect(resolveTracks(mixed, WIDTH)[1]).toBeCloseTo(624, 0);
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
