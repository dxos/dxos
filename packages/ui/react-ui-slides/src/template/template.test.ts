//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import {
  type Grid,
  type SizedGrid,
  addGridCell,
  distributeGridTracks,
  formatGridTracks,
  gridCellFits,
  gridCellKey,
  gridLines,
  gridMainRun,
  moveGridGuide,
  placeGridCell,
  removeGridCells,
  renameGridCell,
  setGridCellProperties,
  setGridMainCount,
  toCellName,
} from '@dxos/react-ui-grid-layout/model';

import { templateToHtml, templateToTailwind } from './template.ts';
import {
  Template,
  hasTemplateEdge,
  makeTemplate,
  normalizeTemplate,
  setTemplateEdge,
  setTemplateSize,
  setTemplateUnit,
  templateCellRole,
  templateRegionKeys,
  templateRegions,
} from './template.ts';

type Track = { unit: 'fr' | 'px' | 'rem'; value: number; main?: boolean };

const px = (value: number): Track => ({ unit: 'px', value });
const fr = (value: number): Track => ({ unit: 'fr', value });
const rem = (value: number): Track => ({ unit: 'rem', value });

/** A page 160rem wide: a gutter each side of three even columns. */
const PAGE = [rem(10), fr(1), fr(1), fr(1), rem(10)];
const WIDTH = 2560;

describe('template', () => {
  const template = makeTemplate();
  const EVEN = '10rem 1fr 1fr 1fr 10rem';
  const cols = (template: Template) => formatGridTracks(template.cols);
  const rows = (template: Template) => formatGridTracks(template.rows);
  const REM = [10, 30, 75, 35, 10].map((value) => ({ unit: 'rem' as const, value }));

  test('a page of gutters, header, footer and an even main grid', ({ expect }) => {
    expect(cols(template)).toBe(EVEN);
    expect(rows(template)).toBe('15rem 1fr 1fr 8rem');
    expect(gridLines(template, 'cols').map(Math.round)).toEqual([0, 160, 907, 1653, 2400, 2560]);
    expect(gridLines(template, 'rows')).toEqual([0, 240, 776, 1312, 1440]);
    expect(gridMainRun(template, 'cols')).toEqual({ from: 1, count: 3 });
    expect(gridMainRun(template, 'rows')).toEqual({ from: 1, count: 2 });
    expect(Schema.is(Template)(template)).toBe(true);
    expect(cols(makeTemplate({ gutter: 0, footer: 0 }))).toBe('1fr 1fr 1fr');
  });

  test('a dragged guide lands on the grid', ({ expect }) => {
    // The header row takes a whole number of rem, and the main rows share what it leaves.
    expect(rows(moveGridGuide(template, 'rows', 0, 300.4))).toBe('19rem 1fr 1fr 8rem');
    expect(rows(moveGridGuide(template, 'rows', 0, 300.4, { step: 32 }))).toBe('18rem 1fr 1fr 8rem');
    expect(rows(moveGridGuide(template, 'rows', 0, 300.4, { step: 0 }))).toBe('18.775rem 1fr 1fr 8rem');
    // A stated size goes down to one line of the grid, and nothing changes where there is no guide.
    expect(gridLines(moveGridGuide(template, 'cols', 0, 5), 'cols')[1]).toBe(16);
    expect(moveGridGuide(template, 'cols', 4, 100)).toBe(template);
    expect(moveGridGuide(template, 'cols', 0, 160)).toBe(template);
  });

  test('a column in fr that is dragged becomes one in rem, and a share again on a half share', ({ expect }) => {
    // The first main column takes a whole number of rem; the other two stay shares and give way together.
    const sized = moveGridGuide(template, 'cols', 1, 1100);
    expect(cols(sized)).toBe('10rem 59rem 1fr 1fr 10rem');
    expect(gridLines(sized, 'cols').slice(2, 4)).toEqual([1104, 1752]);
    expect(Schema.is(Template)(sized)).toBe(true);
    // Near the line where it is twice the next column, or half of it, the guide takes it: a share, in halves.
    expect(cols(moveGridGuide(template, 'cols', 1, 1275, { snapDistance: 8 }))).toBe('10rem 2fr 1fr 1fr 10rem');
    expect(cols(moveGridGuide(template, 'cols', 1, 612, { snapDistance: 8 }))).toBe('10rem 0.5fr 1fr 1fr 10rem');
    expect(cols(moveGridGuide(template, 'cols', 1, 980, { snapDistance: 8 }))).toBe('10rem 51rem 1fr 1fr 10rem');
    // A column a drag left in rem is a share again near such a line: here even with the others.
    expect(cols(moveGridGuide(sized, 'cols', 1, 900, { snapDistance: 8 }))).toBe(EVEN);
    // A gutter is never a share, however near the line.
    expect(cols(moveGridGuide(template, 'cols', 0, 612, { snapDistance: 8 }))).toBe('38rem 1fr 1fr 1fr 10rem');
    // Columns that are all in rem stay in rem: the two the guide divides trade.
    const uneven = { ...template, cols: template.cols.map((col, index) => ({ ...col, ...REM[index] })) };
    expect(cols(uneven)).toBe('10rem 30rem 75rem 35rem 10rem');
    expect(cols(moveGridGuide(uneven, 'cols', 1, 725))).toBe('10rem 35rem 70rem 35rem 10rem');
    // In the middle of the two they are even.
    expect(cols(moveGridGuide(uneven, 'cols', 1, 995, { snapDistance: 8 }))).toBe('10rem 52.5rem 52.5rem 35rem 10rem');
  });

  test('a guide snaps to the mirror of another', ({ expect }) => {
    // Near the mirror of the header's line the footer row takes the header's height.
    expect(rows(moveGridGuide(template, 'rows', 2, 1205, { snapDistance: 8 }))).toBe('15rem 1fr 1fr 15rem');
  });

  test('selected tracks are made even', ({ expect }) => {
    const sized = moveGridGuide(template, 'cols', 1, 1100);
    // The third column is left to share what the two leave, so they are sizes on the grid.
    expect(cols(distributeGridTracks(sized, 'cols', [1, 2]))).toBe('10rem 50rem 50rem 1fr 10rem');
    // All three main columns the same size are one share each again.
    expect(cols(distributeGridTracks(sized, 'cols', [1, 2, 3]))).toBe(EVEN);
    const gutters = moveGridGuide(template, 'cols', 0, 96);
    expect(cols(gutters)).toBe('6rem 1fr 1fr 1fr 10rem');
    expect(cols(distributeGridTracks(gutters, 'cols', [0, 4]))).toBe('8rem 1fr 1fr 1fr 8rem');
    expect(distributeGridTracks(template, 'cols', [1, 2, 3])).toBe(template);
  });

  test('cells stand on tracks and never overlap', ({ expect }) => {
    const title = addGridCell(template, { col: 1, row: 0, colSpan: 3, rowSpan: 1 }, 'title');
    expect(title.id).toBe('cell-1');
    const body = addGridCell(title.grid, { col: 1, row: 1, colSpan: 2, rowSpan: 2 });
    expect(body.id).toBe('cell-2');
    expect(body.grid.cells).toHaveLength(2);
    // Over another cell, or off the page.
    expect(addGridCell(body.grid, { col: 2, row: 2, colSpan: 2, rowSpan: 1 })).toEqual({
      grid: body.grid,
    });
    expect(gridCellFits(body.grid, { col: 4, row: 0, colSpan: 2, rowSpan: 1 })).toBe(false);
    // Moved and resized, on tracks that are free.
    const moved = placeGridCell(body.grid, 'cell-2', { col: 2, row: 1, colSpan: 2, rowSpan: 2 });
    expect(moved.cells[1]).toMatchObject({ col: 2, row: 1, colSpan: 2, rowSpan: 2 });
    expect(placeGridCell(moved, 'cell-2', { col: 2, row: 0, colSpan: 2, rowSpan: 2 })).toBe(moved);
    expect(placeGridCell(moved, 'cell-2', { col: 2, row: 1, colSpan: 2, rowSpan: 2 })).toBe(moved);
    expect(templateCellRole(moved, moved.cells[0])).toBe('header');
    expect(templateCellRole(moved, moved.cells[1])).toBe('body');
    expect(templateCellRole(moved, { col: 0, row: 3, colSpan: 5, rowSpan: 1 })).toBe('footer');
    expect(removeGridCells(moved, ['cell-1']).cells.map((cell) => cell.id)).toEqual(['cell-2']);
    expect(removeGridCells(moved, ['none'])).toBe(moved);
    expect(Schema.is(Template)(moved)).toBe(true);
  });

  test('the main grid takes more or fewer tracks', ({ expect }) => {
    const title = addGridCell(template, { col: 1, row: 0, colSpan: 3, rowSpan: 1 }).grid;
    const last = addGridCell(title, { col: 3, row: 1, colSpan: 1, rowSpan: 1 }).grid;
    const footer = addGridCell(last, { col: 4, row: 3, colSpan: 1, rowSpan: 1 }).grid;
    const wider = setGridMainCount(footer, 'cols', 5);
    expect(cols(wider)).toBe('10rem 1fr 1fr 1fr 1fr 1fr 10rem');
    // The title is still across the main grid, the cell in its last column keeps its one column, and the cell in the
    // gutter stays in the gutter.
    expect(wider.cells.map(({ col, colSpan }) => [col, colSpan])).toEqual([
      [1, 5],
      [3, 1],
      [6, 1],
    ]);
    const narrower = setGridMainCount(footer, 'cols', 2);
    expect(narrower.cells.map(({ id, col, colSpan }) => [id, col, colSpan])).toEqual([
      ['cell-1', 1, 2],
      ['cell-3', 3, 1],
    ]);
    expect(rows(setGridMainCount(template, 'rows', 4))).toBe('15rem 1fr 1fr 1fr 1fr 8rem');
    expect(setGridMainCount(template, 'rows', 2)).toBe(template);
  });

  const laidOut = () => {
    const title = addGridCell(template, { col: 1, row: 0, colSpan: 3, rowSpan: 1 }, 'title').grid;
    const body = addGridCell(title, { col: 1, row: 1, colSpan: 2, rowSpan: 2 }, 'body').grid;
    return addGridCell(body, { col: 3, row: 2, colSpan: 1, rowSpan: 1 }, 'aside').grid;
  };

  test('a cell states how its content stands, and what it is where the rows do not say', ({ expect }) => {
    const page = laidOut();
    expect(page.cells.map((cell) => templateCellRole(page, cell))).toEqual(['header', 'body', 'body']);
    const set = setGridCellProperties(page, ['cell-2', 'cell-3'], { align: 'center', role: 'footer' });
    expect(set.cells.map(({ align, role }) => [align, role])).toEqual([
      [undefined, undefined],
      ['center', 'footer'],
      ['center', 'footer'],
    ]);
    expect(templateCellRole(set, set.cells[1])).toBe('footer');
    expect(Schema.is(Template)(set)).toBe(true);
    // A property given as undefined is taken off, and setting what a cell already has changes nothing.
    const cleared = setGridCellProperties(set, ['cell-2'], { align: undefined });
    expect('align' in cleared.cells[1]).toBe(false);
    expect(cleared.cells[1].role).toBe('footer');
    expect(setGridCellProperties(set, ['cell-2'], { align: 'center' })).toBe(set);
    expect(setGridCellProperties(set, ['none'], { align: 'end' })).toBe(set);
  });

  test('the page takes another size, and its shares what the stated sizes then leave', ({ expect }) => {
    const square = setTemplateSize(template, { width: 1440 });
    expect([square.width, square.height]).toEqual([1440, 1440]);
    expect(cols(square)).toBe(EVEN);
    expect(gridLines(square, 'cols').map(Math.round)).toEqual([0, 160, 533, 907, 1280, 1440]);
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
    const key = (template: Template, id: string) => template.cells.filter((cell) => cell.id === id).map(gridCellKey);
    expect(key(page, 'cell-1')).toEqual(['title']);
    expect(key(renameGridCell(page, 'cell-1', 'Main Heading'), 'cell-1')).toEqual(['main-heading']);
    // A name another cell has, or another cell's id, is refused; a cell keeps its own.
    expect(renameGridCell(page, 'cell-1', 'Body')).toBe(page);
    expect(renameGridCell(page, 'cell-1', 'cell-2')).toBe(page);
    expect(renameGridCell(page, 'cell-1', 'TITLE')).toBe(page);
    // With no name a cell goes by its id.
    expect(key(renameGridCell(page, 'cell-1', ' '), 'cell-1')).toEqual(['cell-1']);
    // A cell is named the same way when it is added.
    const added = addGridCell(makeTemplate(), { col: 1, row: 1, colSpan: 1, rowSpan: 1 }, 'Left Side');
    expect(added.grid.cells.map(gridCellKey)).toEqual(['left-side']);
    // Data that names two cells alike keeps the name on the first.
    const twice = { ...page, cells: page.cells.map((cell) => ({ ...cell, name: 'same' })) };
    expect(normalizeTemplate(twice)?.cells.map(gridCellKey)).toEqual(['same', 'cell-2', 'cell-3']);
    expect(normalizeTemplate(page)).toBe(page);
  });

  test('a template is written as Tailwind classes', ({ expect }) => {
    const page = setGridCellProperties(laidOut(), ['cell-1'], { justify: 'center', classNames: 'uppercase' });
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

  const CARDS: Grid = {
    cols: [
      { unit: 'fr', value: 1 },
      { unit: 'rem', value: 2, role: 'gutter' },
      { unit: 'fr', value: 1 },
    ],
    rows: [{ unit: 'fr', value: 1 }],
    cells: [
      { id: 'a1', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
      { id: 'b1', col: 2, row: 0, colSpan: 1, rowSpan: 1 },
    ],
  };

  /** A title over a cell that holds two cards. */
  const nested = (): Template => ({
    ...makeTemplate({ cols: 1, rows: 1, footer: 0 }),
    cells: [
      { id: 'title', name: 'default', col: 1, row: 0, colSpan: 1, rowSpan: 1 },
      { id: 'cards', col: 1, row: 1, colSpan: 1, rowSpan: 1, grid: CARDS },
    ],
  });

  test('only a cell with no grid is a region, read where its holder stands', ({ expect }) => {
    const regions = templateRegions(nested());
    expect(regions.map(({ cell, path }) => [cell.id, path])).toEqual([
      ['title', []],
      ['a1', ['cards']],
      ['b1', ['cards']],
    ]);
    expect(templateRegionKeys(nested())).toEqual(['default', 'a1', 'b1']);
    expect(regions.map(({ role }) => role)).toEqual(['header', 'body', 'body']);
    // A cell in a grid takes what the cell around the grid is for, unless it says.
    const headed: SizedGrid = {
      ...nested(),
      cells: [{ id: 'cards', col: 1, row: 0, colSpan: 1, rowSpan: 1, grid: CARDS }],
    };
    expect(templateRegions(headed).map(({ role }) => role)).toEqual(['header', 'header']);
  });

  test('a template with a grid in a cell decodes, and is written as nested markup', ({ expect }) => {
    expect(Schema.is(Template)(nested())).toBe(true);
    expect(normalizeTemplate(nested())).toEqual(nested());
    expect(templateToHtml(nested()).split('\n')).toEqual([
      '<div class="grid grid-cols-[10rem_minmax(0,1fr)_10rem] grid-rows-[15rem_minmax(0,1fr)] aspect-[2560/1440]">',
      '  <div data-region="default" class="col-start-2 row-start-1 flex flex-col min-w-0 min-h-0"></div>',
      '  <div class="col-start-2 row-start-2 flex flex-col min-w-0 min-h-0">',
      '    <div class="grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] grid-rows-1 size-full">',
      '      <div data-region="a1" class="col-start-1 row-start-1 flex flex-col min-w-0 min-h-0"></div>',
      '      <div data-region="b1" class="col-start-3 row-start-1 flex flex-col min-w-0 min-h-0"></div>',
      '    </div>',
      '  </div>',
      '</div>',
    ]);
  });

  test('a guide is put on lines the unit apart: a rem where none is stated', ({ expect }) => {
    /** Where the left gutter's line is put when dragged to `position`, in rem from the page's edge. */
    const dragged = (position: number, unit?: number) => {
      const step = unit === undefined ? undefined : unit * 16;
      const moved = moveGridGuide(template, 'cols', 0, position, step === undefined ? {} : { step });
      return gridLines(moved, 'cols')[1] / 16;
    };
    // 197 pixels is 12.31rem: the nearest whole rem, the nearest half and the nearest two.
    expect(dragged(197)).toBe(12);
    expect(dragged(197, 1)).toBe(12);
    expect(dragged(197, 0.5)).toBe(12.5);
    expect(dragged(197, 2)).toBe(12);
    expect(dragged(214, 2)).toBe(14);
    expect(dragged(214, 0.5)).toBe(13.5);
    // A column in `fr` that is dragged takes the unit as well.
    expect(cols(moveGridGuide(template, 'cols', 1, 1100, { step: 32 }))).toBe('10rem 58rem 1fr 1fr 10rem');
    // The unit is stated only where it is not the usual one.
    expect(setTemplateUnit(template, 2).unit).toBe(2);
    expect(setTemplateUnit(setTemplateUnit(template, 2), 1)).toEqual(template);
    expect(setTemplateUnit(template, 1)).toBe(template);
    expect(setTemplateUnit(template, 0)).toBe(template);
    expect(Schema.is(Template)({ ...template, unit: 0.5 })).toBe(true);
    expect(Schema.is(Template)({ ...template, unit: 0 })).toBe(false);
  });
});
