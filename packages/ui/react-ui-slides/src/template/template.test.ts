//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import {
  evenOutTracks,
  expressTracks,
  lineSnapTargets,
  moveLine,
  nearestLineIndex,
  placementBetween,
  placementRect,
  placementsOverlap,
  resolveTracks,
  snapTo,
  snapToGrid,
  trackIndexAt,
  trackLines,
  wholeShares,
} from './layout.ts';
import { templateToHtml, templateToTailwind } from './tailwind.ts';
import {
  Template,
  addTemplateCell,
  cellFits,
  distributeTemplateTracks,
  formatTemplateTracks,
  hasTemplateEdge,
  mainRun,
  makeTemplate,
  moveGuide,
  normalizeTemplate,
  placeTemplateCell,
  removeTemplateCells,
  renameTemplateCell,
  setMainCount,
  setTemplateCellProperties,
  setTemplateEdge,
  setTemplateSize,
  templateCellKey,
  templateCellRole,
  templateLines,
  toCellName,
} from './template.ts';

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

describe('template', () => {
  const template = makeTemplate();
  const EVEN = '10rem 1fr 1fr 1fr 10rem';
  const cols = (template: Template) => formatTemplateTracks(template.cols);
  const rows = (template: Template) => formatTemplateTracks(template.rows);
  const REM = [10, 30, 75, 35, 10].map((value) => ({ unit: 'rem' as const, value }));

  test('a page of gutters, header, footer and an even main grid', ({ expect }) => {
    expect(cols(template)).toBe(EVEN);
    expect(rows(template)).toBe('15rem 1fr 1fr 8rem');
    expect(templateLines(template, 'cols').map(Math.round)).toEqual([0, 160, 907, 1653, 2400, 2560]);
    expect(templateLines(template, 'rows')).toEqual([0, 240, 776, 1312, 1440]);
    expect(mainRun(template, 'cols')).toEqual({ from: 1, count: 3 });
    expect(mainRun(template, 'rows')).toEqual({ from: 1, count: 2 });
    expect(Schema.is(Template)(template)).toBe(true);
    expect(cols(makeTemplate({ gutter: 0, footer: 0 }))).toBe('1fr 1fr 1fr');
  });

  test('a dragged guide lands on the grid', ({ expect }) => {
    // The header row takes a whole number of rem, and the main rows share what it leaves.
    expect(rows(moveGuide(template, 'rows', 0, 300.4))).toBe('19rem 1fr 1fr 8rem');
    expect(rows(moveGuide(template, 'rows', 0, 300.4, { grid: 32 }))).toBe('18rem 1fr 1fr 8rem');
    expect(rows(moveGuide(template, 'rows', 0, 300.4, { grid: 0 }))).toBe('18.775rem 1fr 1fr 8rem');
    // Never narrower than the least a track may be, and nothing changes where there is no guide.
    expect(templateLines(moveGuide(template, 'cols', 0, 5), 'cols')[1]).toBe(48);
    expect(moveGuide(template, 'cols', 4, 100)).toBe(template);
    expect(moveGuide(template, 'cols', 0, 160)).toBe(template);
  });

  test('columns that were even shares become rem when resized, unless whole shares still say them', ({ expect }) => {
    // Off any line the guide takes the grid, and three columns of 59, 34 and 47rem are no ratio of whole shares.
    const sized = moveGuide(template, 'cols', 1, 1100);
    expect(cols(sized)).toBe('10rem 59rem 34rem 47rem 10rem');
    expect(Schema.is(Template)(sized)).toBe(true);
    // Near a third of its two columns the guide takes the third, which whole shares do say.
    const thirds = moveGuide(template, 'cols', 1, 660, { snapDistance: 8 });
    expect(cols(thirds)).toBe('10rem 2fr 4fr 3fr 10rem');
    // Near the middle it takes the middle, and the columns are even again.
    expect(cols(moveGuide(thirds, 'cols', 1, 905, { snapDistance: 8 }))).toBe(EVEN);
    // Columns in rem that a drag puts in a whole ratio are shares again.
    const uneven = { ...template, cols: template.cols.map((col, index) => ({ ...col, ...REM[index] })) };
    expect(cols(uneven)).toBe('10rem 30rem 75rem 35rem 10rem');
    expect(cols(moveGuide(uneven, 'cols', 1, 725))).toBe('10rem 1fr 2fr 1fr 10rem');
  });

  test('a guide snaps to the mirror of another, and to the middle of its tracks', ({ expect }) => {
    // Near the mirror of the header's line the footer row takes the header's height.
    expect(rows(moveGuide(template, 'rows', 2, 1205, { snapDistance: 8 }))).toBe('15rem 1fr 1fr 15rem');
    // The middle of two tracks in rem is kept exactly, off the grid.
    const sized = moveGuide(template, 'cols', 1, 1100);
    expect(cols(moveGuide(sized, 'cols', 1, 900, { snapDistance: 8 }))).toBe('10rem 46.5rem 46.5rem 47rem 10rem');
  });

  test('selected tracks are made even', ({ expect }) => {
    const sized = moveGuide(template, 'cols', 1, 1100);
    expect(cols(distributeTemplateTracks(sized, 'cols', [1, 2]))).toBe('10rem 46.5rem 46.5rem 47rem 10rem');
    // All three main columns the same size are even shares again.
    expect(cols(distributeTemplateTracks(sized, 'cols', [1, 2, 3]))).toBe(EVEN);
    const gutters = moveGuide(template, 'cols', 0, 96);
    expect(cols(gutters)).toBe('6rem 1fr 1fr 1fr 10rem');
    expect(cols(distributeTemplateTracks(gutters, 'cols', [0, 4]))).toBe('8rem 1fr 1fr 1fr 8rem');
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
    expect(cols(wider)).toBe('10rem 1fr 1fr 1fr 1fr 1fr 10rem');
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
    expect(rows(setMainCount(template, 'rows', 4))).toBe('15rem 1fr 1fr 1fr 1fr 8rem');
    expect(setMainCount(template, 'rows', 2)).toBe(template);
  });

  const laidOut = () => {
    const title = addTemplateCell(template, { col: 1, row: 0, colSpan: 3, rowSpan: 1 }, 'title').template;
    const body = addTemplateCell(title, { col: 1, row: 1, colSpan: 2, rowSpan: 2 }, 'body').template;
    return addTemplateCell(body, { col: 3, row: 2, colSpan: 1, rowSpan: 1 }, 'aside').template;
  };

  test('a cell states how its content stands, and what it is where the rows do not say', ({ expect }) => {
    const page = laidOut();
    expect(page.cells.map((cell) => templateCellRole(page, cell))).toEqual(['header', 'body', 'body']);
    const set = setTemplateCellProperties(page, ['cell-2', 'cell-3'], { align: 'center', role: 'footer' });
    expect(set.cells.map(({ align, role }) => [align, role])).toEqual([
      [undefined, undefined],
      ['center', 'footer'],
      ['center', 'footer'],
    ]);
    expect(templateCellRole(set, set.cells[1])).toBe('footer');
    expect(Schema.is(Template)(set)).toBe(true);
    // A property given as undefined is taken off, and setting what a cell already has changes nothing.
    const cleared = setTemplateCellProperties(set, ['cell-2'], { align: undefined });
    expect('align' in cleared.cells[1]).toBe(false);
    expect(cleared.cells[1].role).toBe('footer');
    expect(setTemplateCellProperties(set, ['cell-2'], { align: 'center' })).toBe(set);
    expect(setTemplateCellProperties(set, ['none'], { align: 'end' })).toBe(set);
  });

  test('the page takes another size, and its shares what the stated sizes then leave', ({ expect }) => {
    const square = setTemplateSize(template, { width: 1440 });
    expect([square.width, square.height]).toEqual([1440, 1440]);
    expect(cols(square)).toBe(EVEN);
    expect(templateLines(square, 'cols').map(Math.round)).toEqual([0, 160, 533, 907, 1280, 1440]);
    expect(setTemplateSize(template, { width: 2560 })).toBe(template);
    expect(setTemplateSize(template, { width: 0, height: -1 })).toBe(template);
  });

  test('a gutter, a header or a footer is added and taken away, and the cells keep their tracks', ({ expect }) => {
    const page = laidOut();
    expect((['left', 'right', 'header', 'footer'] as const).map((edge) => hasTemplateEdge(page, edge))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    // Without the left gutter every cell stands a column earlier.
    const flush = setTemplateEdge(page, 'left', 0);
    expect(cols(flush)).toBe('1fr 1fr 1fr 10rem');
    expect(flush.cells.map((cell) => cell.col)).toEqual([0, 0, 2]);
    expect(hasTemplateEdge(flush, 'left')).toBe(false);
    // Put back, they stand where they did.
    expect(setTemplateEdge(flush, 'left', 10)).toEqual(page);
    // The header row goes with the cell that stood wholly in it.
    const headless = setTemplateEdge(page, 'header', 0);
    expect(rows(headless)).toBe('1fr 1fr 8rem');
    expect(headless.cells.map((cell) => [cell.name, cell.row])).toEqual([
      ['body', 0],
      ['aside', 1],
    ]);
    // An edge that is there takes the size, and one that is not stays away.
    expect(rows(setTemplateEdge(page, 'footer', 12))).toBe('15rem 1fr 1fr 12rem');
    expect(setTemplateEdge(flush, 'left', 0)).toBe(flush);
    expect(setTemplateEdge(page, 'footer', 8)).toBe(page);
  });

  test('data that is no template is refused, and cells that could not stand are dropped', ({ expect }) => {
    const page = laidOut();
    expect(normalizeTemplate(page)).toBe(page);
    expect(normalizeTemplate({ ...page, cols: [] })).toBeUndefined();
    expect(normalizeTemplate({ ...page, width: 0 })).toBeUndefined();
    expect(normalizeTemplate({ cols: 3 })).toBeUndefined();
    const over = { id: 'over', col: 2, row: 1, colSpan: 1, rowSpan: 1 };
    const outside = { id: 'outside', col: 4, row: 3, colSpan: 2, rowSpan: 1 };
    const twice = { ...page.cells[2], col: 3, row: 1 };
    expect(normalizeTemplate({ ...page, cells: [...page.cells, over, outside, twice] })?.cells).toEqual(page.cells);
  });

  test('a cell is named as a marker can carry it, and no two cells share a name', ({ expect }) => {
    expect(toCellName('  Main Heading! ')).toBe('main-heading');
    expect(toCellName('bottom_left 2')).toBe('bottom-left-2');
    expect(toCellName('—')).toBe('');
    const page = laidOut();
    const key = (template: Template, id: string) =>
      template.cells.filter((cell) => cell.id === id).map(templateCellKey);
    expect(key(page, 'cell-1')).toEqual(['title']);
    expect(key(renameTemplateCell(page, 'cell-1', 'Main Heading'), 'cell-1')).toEqual(['main-heading']);
    // A name another cell has, or another cell's id, is refused; a cell keeps its own.
    expect(renameTemplateCell(page, 'cell-1', 'Body')).toBe(page);
    expect(renameTemplateCell(page, 'cell-1', 'cell-2')).toBe(page);
    expect(renameTemplateCell(page, 'cell-1', 'TITLE')).toBe(page);
    // With no name a cell goes by its id.
    expect(key(renameTemplateCell(page, 'cell-1', ' '), 'cell-1')).toEqual(['cell-1']);
    // A cell is named the same way when it is added.
    const added = addTemplateCell(makeTemplate(), { col: 1, row: 1, colSpan: 1, rowSpan: 1 }, 'Left Side');
    expect(added.template.cells.map(templateCellKey)).toEqual(['left-side']);
    // Data that names two cells alike keeps the name on the first.
    const twice = { ...page, cells: page.cells.map((cell) => ({ ...cell, name: 'same' })) };
    expect(normalizeTemplate(twice)?.cells.map(templateCellKey)).toEqual(['same', 'cell-2', 'cell-3']);
    expect(normalizeTemplate(page)).toBe(page);
  });

  test('a template is written as Tailwind classes', ({ expect }) => {
    const page = setTemplateCellProperties(laidOut(), ['cell-1'], { justify: 'center', classNames: 'uppercase' });
    const classes = templateToTailwind(page);
    expect(classes.container).toBe(
      'grid grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_10rem] grid-rows-[15rem_minmax(0,1fr)_minmax(0,1fr)_8rem] aspect-[2560/1440]',
    );
    expect(classes.cells).toEqual([
      {
        id: 'cell-1',
        name: 'title',
        classNames:
          'col-start-2 col-span-3 row-start-1 flex flex-col min-w-0 min-h-0 items-center text-center uppercase',
      },
      {
        id: 'cell-2',
        name: 'body',
        classNames: 'col-start-2 col-span-2 row-start-2 row-span-2 flex flex-col min-w-0 min-h-0',
      },
      { id: 'cell-3', name: 'aside', classNames: 'col-start-4 row-start-3 flex flex-col min-w-0 min-h-0' },
    ]);
    // Even shares are the classes a person would write.
    expect(templateToTailwind(makeTemplate({ gutter: 0, header: 0, footer: 0 })).container).toBe(
      'grid grid-cols-3 grid-rows-2 aspect-[2560/1440]',
    );
    expect(templateToHtml(page).split('\n')).toEqual([
      `<div class="${classes.container}">`,
      `  <div data-region="title" class="${classes.cells[0].classNames}"></div>`,
      `  <div data-region="body" class="${classes.cells[1].classNames}"></div>`,
      `  <div data-region="aside" class="${classes.cells[2].classNames}"></div>`,
      '</div>',
    ]);
  });
});
