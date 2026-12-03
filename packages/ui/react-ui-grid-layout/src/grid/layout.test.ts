//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  evenOutTracks,
  expressTracks,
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
  trackIndexAt,
  trackLines,
  wholeShares,
} from './layout.ts';

type Track = { unit: 'fr' | 'px' | 'rem'; value: number; main?: boolean };

const px = (value: number): Track => ({ unit: 'px', value });
const fr = (value: number): Track => ({ unit: 'fr', value });
const rem = (value: number): Track => ({ unit: 'rem', value });

/** A page 160rem wide: a gutter each side of three even columns. */
const PAGE = [rem(10), fr(1), fr(1), fr(1), rem(10)];
const WIDTH = 2560;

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
    // Between two shares, also where one is twice the other.
    expect(lineSnapTargets([0, 300, 600, 900], 0, true).slice(-2)).toEqual([200, 400]);
  });

  test('sizes are whole shares only in a ratio of small whole numbers', ({ expect }) => {
    expect(wholeShares([350, 700, 350])).toEqual([1, 2, 1]);
    expect(wholeShares([746.67, 746.67, 746.66])).toEqual([1, 1, 1]);
    expect(wholeShares([600, 800])).toEqual([3, 4]);
    expect(wholeShares([544, 949.33, 746.67])).toBeUndefined();
    expect(wholeShares([100, 800])).toBeUndefined();
    expect(wholeShares([])).toBeUndefined();
  });

  test('tracks are written as whole shares, or else in rem on the grid', ({ expect }) => {
    // The line a drag put at 704 stays; the line between the other two shares moves to the grid.
    expect(expressTracks(PAGE, [160, 544, 949.33, 746.67, 160], { exact: 2 })).toEqual([
      rem(10),
      rem(34),
      rem(59),
      rem(47),
      rem(10),
    ]);
    expect(expressTracks(PAGE, [160, 560, 1120, 560, 160])).toEqual([rem(10), fr(1), fr(2), fr(1), rem(10)]);
    // Tracks named as sharing the space go back to shares when their sizes allow.
    const main = (value: number): Track => ({ unit: 'rem', value, main: true });
    const sized = [rem(10), main(35), main(70), main(35), rem(10)];
    expect(expressTracks(sized, resolveTracks(sized, WIDTH), { shareable: (track) => track.main === true })).toEqual([
      rem(10),
      { ...fr(1), main: true },
      { ...fr(2), main: true },
      { ...fr(1), main: true },
      rem(10),
    ]);
    expect(expressTracks(sized, resolveTracks(sized, WIDTH))).toEqual(sized);
    expect(expressTracks([px(100), px(200)], [120.4, 179.6])).toEqual([px(120), px(180)]);
  });

  test('a line between two shares sizes those two', ({ expect }) => {
    // On the grid the three columns stand in no whole ratio, so all are written in rem.
    expect(moveLine(PAGE, WIDTH, 1, 704)).toEqual([rem(10), rem(34), rem(59), rem(47), rem(10)]);
    // A third of the way across its two columns, they still share the space.
    expect(moveLine(PAGE, WIDTH, 1, 160 + (2240 * 2) / 9)).toEqual([rem(10), fr(2), fr(4), fr(3), rem(10)]);
    expect(moveLine([rem(10), rem(20)], 480, 0, 240)).toEqual([rem(15), rem(15)]);
    expect(moveLine(PAGE, WIDTH, 4, 100)).toEqual(PAGE);
  });

  test('a line between a stated size and a share changes the size, and the shares give way together', ({ expect }) => {
    expect(moveLine(PAGE, WIDTH, 0, 256)).toEqual([rem(16), fr(1), fr(1), fr(1), rem(10)]);
    expect(moveLine(PAGE, WIDTH, 3, 2304)).toEqual([rem(10), fr(1), fr(1), fr(1), rem(16)]);
    // A share before the line moves it too: the line still lands where it is put.
    const centred = moveLine([fr(1), rem(10), fr(1)], 1000, 0, 400);
    expect(centred).toEqual([fr(1), rem(12.5), fr(1)]);
    expect(trackLines(resolveTracks(centred, 1000))).toEqual([0, 400, 600, 1000]);
    // Never narrower than the least a track may be.
    expect(moveLine(PAGE, WIDTH, 0, 5)).toEqual([rem(3), fr(1), fr(1), fr(1), rem(10)]);
    expect(resolveTracks(moveLine(PAGE, WIDTH, 0, 5000), WIDTH)[1]).toBe(48);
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
    const main = (track: Track): Track => ({ ...track, main: true });
    const shareable = (track: Track) => track.main === true;
    const sized = [rem(10), main(rem(34)), main(rem(59)), main(rem(47)), rem(10)];
    expect(evenOutTracks(sized, WIDTH, [1, 2], { shareable })).toEqual([
      rem(10),
      main(rem(46.5)),
      main(rem(46.5)),
      main(rem(47)),
      rem(10),
    ]);
    expect(evenOutTracks(sized, WIDTH, [1, 2, 3], { shareable })).toEqual([
      rem(10),
      main(fr(1)),
      main(fr(1)),
      main(fr(1)),
      rem(10),
    ]);
    expect(evenOutTracks([rem(6), fr(1), fr(1), fr(1), rem(14)], WIDTH, [0, 4])).toEqual(PAGE);
    // Not next to each other: each takes the mean, and the track between keeps its size.
    expect(evenOutTracks([fr(1), fr(2), fr(3)], 600, [0, 2])).toEqual([fr(1), fr(1), fr(1)]);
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
