//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { formatTracks, placeCells, serializeGrid } from '../../markdown/index.ts';
import {
  evenOutTracks,
  lineSnapTargets,
  moveLine,
  nearestLineIndex,
  placementBetween,
  placementRect,
  placementsOverlap,
  resolveTracks,
  sizeTracks,
  snapTo,
  trackIndexAt,
  trackLines,
} from './layout.ts';
import {
  Template,
  addTemplateCell,
  cellFits,
  distributeTemplateTracks,
  mainRun,
  makeTemplate,
  moveGuide,
  placeTemplateCell,
  removeTemplateCells,
  setMainCount,
  templateCellRole,
  templateLines,
  templateToGrid,
} from './template.ts';

const px = (value: number) => ({ unit: 'px', value }) as const;
const fr = (value: number) => ({ unit: 'fr', value }) as const;

describe('layout', () => {
  test('shares divide what the explicit sizes leave', ({ expect }) => {
    expect(resolveTracks([px(100), fr(1), fr(3), px(100)], 1000)).toEqual([100, 200, 600, 100]);
    expect(resolveTracks([px(100), px(200)], 1000)).toEqual([100, 200]);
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

  test('snaps to the nearest target in reach, the earlier of two as near', ({ expect }) => {
    expect(snapTo(104, [100, 200], 8)).toBe(100);
    expect(snapTo(110, [100, 200], 8)).toBeUndefined();
    expect(snapTo(150, [140, 160], 10)).toBe(140);
    expect(snapTo(158, [140, 160], 10)).toBe(160);
  });

  test('a line snaps to the middle of its tracks, the middle of the axis and the mirror of the other lines', ({
    expect,
  }) => {
    // The line after the third track of [0, 100, 300, 900, 1000] stands at 900.
    expect(lineSnapTargets([0, 100, 300, 900, 1000], 2)).toEqual([650, 500, 1000, 900, 700, 0]);
  });

  test('a sized track keeps its unit and the others keep their sizes', ({ expect }) => {
    const tracks = [px(100), fr(1), fr(1), fr(1), px(100)];
    const moved = moveLine(tracks, 1000, 1, 300);
    expect(moved).toEqual([px(100), fr(0.75), fr(1.25), fr(1), px(100)]);
    expect(resolveTracks(moved, 1000).map(Math.round)).toEqual([100, 200, 333, 267, 100]);
    // A gutter takes pixels, and the share beside it gives them up alone.
    const gutter = moveLine(tracks, 1000, 0, 180);
    expect(gutter).toEqual([px(180), fr(0.7), fr(1), fr(1), px(100)]);
    expect(resolveTracks(gutter, 1000).map(Math.round)).toEqual([180, 187, 267, 267, 100]);
    expect(sizeTracks(tracks, 1000, new Map())).toEqual(tracks);
  });

  test('tracks are made even among themselves', ({ expect }) => {
    const tracks = [px(60), fr(0.5), fr(1.5), fr(1), px(140)];
    expect(evenOutTracks(tracks, 1000, [1, 2])).toEqual([px(60), fr(1), fr(1), fr(1), px(140)]);
    expect(evenOutTracks(tracks, 1000, [0, 4])).toEqual([px(100), fr(0.5), fr(1.5), fr(1), px(100)]);
    expect(evenOutTracks(tracks, 1000, [2])).toEqual(tracks);
    // Not next to each other: each takes the mean, and the track between keeps its size.
    const apart = evenOutTracks([fr(1), fr(2), fr(3)], 600, [0, 2]);
    expect(apart).toEqual([fr(2), fr(2), fr(2)].map(() => fr(1)));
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

describe('template', () => {
  const template = makeTemplate();

  test('a page of gutters, header, footer and an even main grid', ({ expect }) => {
    expect(formatTracks(template.cols)).toBe('160px 1fr 1fr 1fr 160px');
    expect(formatTracks(template.rows)).toBe('240px 1fr 1fr 120px');
    expect(templateLines(template, 'cols').map(Math.round)).toEqual([0, 160, 907, 1653, 2400, 2560]);
    expect(templateLines(template, 'rows')).toEqual([0, 240, 780, 1320, 1440]);
    expect(mainRun(template, 'cols')).toEqual({ from: 1, count: 3 });
    expect(mainRun(template, 'rows')).toEqual({ from: 1, count: 2 });
    expect(Schema.is(Template)(template)).toBe(true);
    expect(formatTracks(makeTemplate({ gutter: 0, footer: 0 }).cols)).toBe('3');
  });

  test('a guide moves between its neighbours and snaps', ({ expect }) => {
    // Free: the header row takes the pixels it is dragged to.
    expect(formatTracks(moveGuide(template, 'rows', 0, 300.4).rows)).toBe('300px 0.8889fr 1fr 120px');
    // Near the mirror of the footer's line the footer row takes the header's height.
    const footer = moveGuide(template, 'rows', 2, 1205, 8);
    expect(formatTracks(footer.rows)).toBe('240px 1fr 0.7778fr 240px');
    // Near the middle of its two columns a guide takes the middle, and the columns are even again.
    const uneven = moveGuide(template, 'cols', 1, 1100);
    expect(formatTracks(uneven.cols)).toBe('160px 1.2589fr 0.7411fr 1fr 160px');
    expect(formatTracks(moveGuide(uneven, 'cols', 1, 910, 8).cols)).toBe('160px 1fr 1fr 1fr 160px');
    // Never narrower than the least a track may be, and nothing changes where there is no guide.
    expect(templateLines(moveGuide(template, 'cols', 0, 5), 'cols')[1]).toBe(48);
    expect(moveGuide(template, 'cols', 4, 100)).toBe(template);
    expect(moveGuide(template, 'cols', 0, 160)).toBe(template);
  });

  test('selected tracks are made even', ({ expect }) => {
    const uneven = moveGuide(template, 'cols', 1, 1100);
    expect(formatTracks(distributeTemplateTracks(uneven, 'cols', [1, 2]).cols)).toBe('160px 1fr 1fr 1fr 160px');
    const gutters = moveGuide(template, 'cols', 0, 100);
    expect(formatTracks(distributeTemplateTracks(gutters, 'cols', [0, 4]).cols)).toBe('130px 1.0804fr 1fr 1fr 130px');
    expect(distributeTemplateTracks(template, 'cols', [1, 2, 3])).toBe(template);
  });

  test('cells stand on tracks and never overlap', ({ expect }) => {
    const title = addTemplateCell(template, { col: 1, row: 0, colSpan: 3, rowSpan: 1 }, 'title');
    expect(title.id).toBe('cell-1');
    const body = addTemplateCell(title.template, { col: 1, row: 1, colSpan: 2, rowSpan: 2 });
    expect(body.id).toBe('cell-2');
    expect(body.template.cells).toHaveLength(2);
    // Over another cell, or off the page.
    expect(addTemplateCell(body.template, { col: 2, row: 2, colSpan: 2, rowSpan: 1 })).toEqual({
      template: body.template,
    });
    expect(cellFits(body.template, { col: 4, row: 0, colSpan: 2, rowSpan: 1 })).toBe(false);
    // Moved and resized, on tracks that are free.
    const moved = placeTemplateCell(body.template, 'cell-2', { col: 2, row: 1, colSpan: 2, rowSpan: 2 });
    expect(moved.cells[1]).toMatchObject({ col: 2, row: 1, colSpan: 2, rowSpan: 2 });
    expect(placeTemplateCell(moved, 'cell-2', { col: 2, row: 0, colSpan: 2, rowSpan: 2 })).toBe(moved);
    expect(placeTemplateCell(moved, 'cell-2', { col: 2, row: 1, colSpan: 2, rowSpan: 2 })).toBe(moved);
    expect(templateCellRole(moved, moved.cells[0])).toBe('header');
    expect(templateCellRole(moved, moved.cells[1])).toBe('body');
    expect(templateCellRole(moved, { col: 0, row: 3, colSpan: 5, rowSpan: 1 })).toBe('footer');
    expect(removeTemplateCells(moved, ['cell-1']).cells.map((cell) => cell.id)).toEqual(['cell-2']);
    expect(removeTemplateCells(moved, ['none'])).toBe(moved);
    expect(Schema.is(Template)(moved)).toBe(true);
  });

  test('the main grid takes more or fewer tracks', ({ expect }) => {
    const title = addTemplateCell(template, { col: 1, row: 0, colSpan: 3, rowSpan: 1 }).template;
    const last = addTemplateCell(title, { col: 3, row: 1, colSpan: 1, rowSpan: 1 }).template;
    const footer = addTemplateCell(last, { col: 4, row: 3, colSpan: 1, rowSpan: 1 }).template;
    const wider = setMainCount(footer, 'cols', 5);
    expect(formatTracks(wider.cols)).toBe('160px 1fr 1fr 1fr 1fr 1fr 160px');
    // The title is still across the main grid, the cell in its last column keeps its one column, and the cell in the
    // gutter stays in the gutter.
    expect(wider.cells.map(({ col, colSpan }) => [col, colSpan])).toEqual([
      [1, 5],
      [3, 1],
      [6, 1],
    ]);
    const narrower = setMainCount(footer, 'cols', 2);
    expect(narrower.cells.map(({ id, col, colSpan }) => [id, col, colSpan])).toEqual([
      ['cell-1', 1, 2],
      ['cell-3', 3, 1],
    ]);
    expect(formatTracks(setMainCount(template, 'rows', 4).rows)).toBe('240px 1fr 1fr 1fr 1fr 120px');
    expect(setMainCount(template, 'rows', 2)).toBe(template);
  });

  test('a template is written as a grid whose cells land where the template put them', ({ expect }) => {
    const title = addTemplateCell(template, { col: 1, row: 0, colSpan: 3, rowSpan: 1 }).template;
    const body = addTemplateCell(title, { col: 1, row: 1, colSpan: 2, rowSpan: 2 }).template;
    const aside = addTemplateCell(body, { col: 3, row: 2, colSpan: 1, rowSpan: 1 }).template;
    const grid = templateToGrid(aside);
    expect(serializeGrid(grid).split('\n')[0]).toBe('<Grid cols="160px 1fr 1fr 1fr 160px" rows="240px 1fr 1fr 120px">');
    const placed = placeCells(grid);
    expect(placed).toHaveLength(15);
    for (const { col, row, colSpan, rowSpan } of aside.cells) {
      expect(placed).toContainEqual({ col, row, colSpan, rowSpan });
    }
    // Every track of the page is held by a cell, so none collapses and none is placed twice.
    expect(placed.reduce((count, { colSpan, rowSpan }) => count + colSpan * rowSpan, 0)).toBe(5 * 4);
    expect(grid.cells.find((cell) => cell.attributes.role === 'header')?.attributes.colSpan).toBe('3');
  });
});
