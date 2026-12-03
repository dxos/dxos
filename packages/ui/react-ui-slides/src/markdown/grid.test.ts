//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import {
  cellAt,
  distributeTracks,
  gridAt,
  leafPaths,
  placeCells,
  removeCell,
  removeCells,
  resizeTracks,
  rowCount,
  setCellAttribute,
  setCellContent,
  setTrack,
  splitCell,
  trackAt,
  trackBoundaries,
} from './grid-edit.ts';
import { unindentGrids } from './grid-indent.ts';
import {
  type Grid,
  evenTracks,
  findGrids,
  formatTracks,
  isGrid,
  parseTracks,
  replaceGrid,
  serializeGrid,
} from './grid.ts';

const NESTED = [
  '<Grid cols="2fr 1fr">',
  '<Cell>',
  '# Title',
  '</Cell>',
  '<Cell>',
  '<Grid rows="auto 1fr 1fr">',
  '<Cell>',
  '![logo](logo.png)',
  '</Cell>',
  '<Cell>',
  '</Cell>',
  '<Cell>',
  '</Cell>',
  '</Grid>',
  '</Cell>',
  '</Grid>',
].join('\n\n');

/** The same grid as the serializer writes it, each tag's contents indented. */
const INDENTED = [
  '<Grid cols="2fr 1fr">',
  '  <Cell>',
  '    # Title',
  '  </Cell>',
  '  <Cell>',
  '    <Grid rows="auto 1fr 1fr">',
  '      <Cell>',
  '        ![logo](logo.png)',
  '      </Cell>',
  '      <Cell>',
  '      </Cell>',
  '      <Cell>',
  '      </Cell>',
  '    </Grid>',
  '  </Cell>',
  '</Grid>',
].join('\n\n');

const TWO = '<Grid cols="2">\n\n<Cell>\n\nA\n\n</Cell>\n\n<Cell>\n\nB\n\n</Cell>\n\n</Grid>';

/** Markup with its indentation taken out, to compare what was written where the indentation is not the point. */
const flat = (grid: Grid): string => unindentGrids(serializeGrid(grid)).text;

const parse = (content: string): Grid => {
  const [block] = findGrids(content);
  expect(block).toBeDefined();
  return block.grid;
};

describe('tracks', () => {
  test('a count is that many even tracks', () => {
    expect(parseTracks('3')).toEqual(evenTracks(3));
  });

  test('a list sizes each track', () => {
    expect(parseTracks('2fr 1fr auto 640px')).toEqual([
      { unit: 'fr', value: 2 },
      { unit: 'fr', value: 1 },
      { unit: 'auto' },
      { unit: 'px', value: 640 },
    ]);
  });

  test('anything else, or more tracks than a slide holds, is refused', () => {
    for (const value of ['', '0', '13', '2fr wide', '-1fr', '0px', '10%']) {
      expect(parseTracks(value), value).toBeUndefined();
    }
  });

  test('even tracks are written as their count, sized ones as a list', () => {
    expect(formatTracks(evenTracks(3))).toBe('3');
    expect(formatTracks(parseTracks('1.5fr 1fr auto 320px') ?? [])).toBe('1.5fr 1fr auto 320px');
  });
});

describe('findGrids', () => {
  test('reads tracks, cells and a grid nested in a cell', () => {
    const grid = parse(NESTED);
    expect(formatTracks(grid.cols)).toBe('2fr 1fr');
    expect(grid.rows).toEqual([]);
    expect(grid.cells.map((cell) => cell.tag)).toEqual(['cell', 'cell']);
    expect(grid.cells[0].content).toBe('# Title');
    const nested = grid.cells[1].content;
    expect(isGrid(nested) && formatTracks(nested.rows)).toBe('auto 1fr 1fr');
    expect(isGrid(nested) && nested.cells.map((cell) => cell.content)).toEqual(['![logo](logo.png)', '', '']);
  });

  test('keeps every attribute it does not lift out', () => {
    const grid = parse(
      '<Grid cols="2" align="center" data-x="1">\n\n<Card colSpan="2" icon="brain">\n\nA\n\n</Card>\n\n</Grid>',
    );
    expect(grid.attributes).toEqual({ 'align': 'center', 'data-x': '1' });
    expect(grid.cells[0]).toEqual({ tag: 'card', attributes: { colSpan: '2', icon: 'brain' }, content: 'A' });
  });

  test('reports the range of each outermost grid, and leaves fenced code alone', () => {
    const content = '# Slide\n\n```html\n<Grid>\n```\n\n<Grid cols="2">\n\n</Grid>\n\nAfter';
    const blocks = findGrids(content);
    expect(blocks).toHaveLength(1);
    expect(content.slice(blocks[0].from, blocks[0].to)).toBe('<Grid cols="2">\n\n</Grid>');
  });

  test('content written straight inside a grid is a cell with no tag', () => {
    const grid = parse('<Grid cols="2">\n\nLoose\n\n<Cell>\n\nA\n\n</Cell>\n\n</Grid>');
    expect(grid.cells).toEqual([
      { attributes: {}, content: 'Loose' },
      { tag: 'cell', attributes: {}, content: 'A' },
    ]);
  });

  test('half-typed markup inside a cell is text, and the grid around it still reads', () => {
    const grid = parse('<Grid cols="2">\n\n<Cell>\n\n<Grid>\n\n</Cell>\n\n<Cell>\n\n</Card>\n\n</Cell>\n\n</Grid>');
    expect(grid.cells.map((cell) => cell.content)).toEqual(['<Grid>', '</Card>']);
  });

  test('a cell holding a grid and anything else is markdown', () => {
    const grid = parse('<Grid>\n\n<Cell>\n\nIntro\n\n<Grid cols="2">\n\n</Grid>\n\n</Cell>\n\n</Grid>');
    expect(grid.cells[0].content).toBe('Intro\n\n<Grid cols="2">\n\n</Grid>');
  });
});

describe('serializeGrid', () => {
  test('indents what each tag wraps, and reads the indented markup as the same grid', () => {
    expect(serializeGrid(parse(NESTED))).toBe(INDENTED);
    expect(parse(INDENTED)).toEqual(parse(NESTED));
    expect(serializeGrid(parse(INDENTED))).toBe(INDENTED);
  });

  test("indentation that is the text's own survives, indented with its cell or not", () => {
    const content = '- a\n  - b\n\n```html\n  <Cell>\n```';
    const grid: Grid = {
      cols: evenTracks(1),
      rows: [],
      attributes: {},
      cells: [{ tag: 'cell', attributes: {}, content }],
    };
    expect(parse(serializeGrid(grid))).toEqual(grid);
    expect(parse(`<Grid>\n\n<Cell>\n\n${content}\n\n</Cell>\n\n</Grid>`)).toEqual(grid);
  });

  test('a range read from indented markup is a range of that markup', () => {
    const content = `# Slide\n\n${INDENTED}\n\nAfter`;
    const [block] = findGrids(content);
    expect(content.slice(block.from, block.to)).toBe(INDENTED);
  });

  test('reads back what it wrote, whatever whitespace a cell holds', () => {
    for (const content of ['', 'a', 'a\n', '\na', '\n', '  a  ', 'a\n\nb\n\n']) {
      const grid: Grid = {
        cols: evenTracks(2),
        rows: [],
        attributes: {},
        cells: [{ tag: 'cell', attributes: {}, content }],
      };
      expect(parse(serializeGrid(grid)), JSON.stringify(content)).toEqual(grid);
    }
  });

  test('replaces only the range the grid was read from', () => {
    const content = `# Slide\n\n${NESTED}\n\nAfter`;
    const [block] = findGrids(content);
    const next = replaceGrid(content, block, setCellContent(block.grid, [0], '# Changed'));
    expect(next).toBe(`# Slide\n\n${INDENTED.replace('# Title', '# Changed')}\n\nAfter`);
  });
});

describe('placeCells', () => {
  test('fills rows in reading order, around the cells that span', () => {
    const grid = parse(
      '<Grid cols="3">\n\n<Cell colSpan="2">\n\n</Cell>\n\n<Cell rowSpan="2">\n\n</Cell>\n\n<Cell>\n\n</Cell>\n\n<Cell>\n\n</Cell>\n\n</Grid>',
    );
    expect(placeCells(grid)).toEqual([
      { col: 0, row: 0, colSpan: 2, rowSpan: 1 },
      { col: 2, row: 0, colSpan: 1, rowSpan: 2 },
      { col: 0, row: 1, colSpan: 1, rowSpan: 1 },
      { col: 1, row: 1, colSpan: 1, rowSpan: 1 },
    ]);
    expect(rowCount(grid)).toBe(2);
  });
});

describe('splitCell', () => {
  test("a grid's only cell is split by the grid's own tracks", () => {
    const { grid, path } = splitCell(parse('<Grid>\n\n<Cell>\n\nA\n\n</Cell>\n\n</Grid>'), [0], 'cols', 3);
    expect(flat(grid)).toBe(
      '<Grid cols="3">\n\n<Cell>\n\nA\n\n</Cell>\n\n<Cell>\n\n</Cell>\n\n<Cell>\n\n</Cell>\n\n</Grid>',
    );
    expect(path).toEqual([0]);
  });

  test('a cell among others takes a grid of its own, and keeps its content first', () => {
    const { grid, path } = splitCell(parse(NESTED), [0], 'rows', 2);
    expect(formatTracks(grid.cols)).toBe('2fr 1fr');
    const nested = gridAt(grid, [0]);
    expect(nested && formatTracks(nested.rows)).toBe('2');
    expect(nested?.cells.map((cell) => cell.content)).toEqual(['# Title', '']);
    expect(path).toEqual([0, 0]);
  });
});

describe('setCellAttribute', () => {
  test('writes an attribute on the cell, and takes it off again', () => {
    const grid = parse('<Grid cols="2">\n\n<Cell colSpan="1">\n\nA\n\n</Cell>\n\n<Cell>\n\nB\n\n</Cell>\n\n</Grid>');
    const aligned = setCellAttribute(grid, [0], 'align', 'end');
    expect(serializeGrid(aligned)).toContain('<Cell colSpan="1" align="end">');
    expect(serializeGrid(setCellAttribute(aligned, [0], 'align', 'center'))).toContain(
      '<Cell colSpan="1" align="center">',
    );
    expect(setCellAttribute(aligned, [0], 'align', undefined)).toEqual(grid);
  });

  test('content written straight into a grid takes a cell to carry it', () => {
    const grid = parse('<Grid>\n\nBare\n\n</Grid>');
    expect(serializeGrid(setCellAttribute(grid, [0], 'fit', 'cover'))).toBe(
      '<Grid>\n\n  <Cell fit="cover">\n\n    Bare\n\n  </Cell>\n\n</Grid>',
    );
  });
});

describe('removeCell', () => {
  test('a row gives up the track of the cell it loses', () => {
    const row = parse(
      '<Grid cols="2fr 1fr 3fr">\n\n<Cell>\n\nA\n\n</Cell>\n\n<Cell>\n\nB\n\n</Cell>\n\n<Cell>\n\nC\n\n</Cell>\n\n</Grid>',
    );
    const removed = removeCell(row, [1]);
    expect(formatTracks(removed.grid.cols)).toBe('2fr 3fr');
    expect(removed.grid.cells.map((cell) => cell.content)).toEqual(['A', 'C']);
    expect(removed.path).toEqual([1]);
  });

  test('a nested grid left with one cell collapses into the cell around it', () => {
    const split = splitCell(parse(NESTED), [0], 'cols', 2);
    const { grid, path } = removeCell(split.grid, [0, 1]);
    expect(flat(grid)).toBe(NESTED);
    expect(path).toEqual([0]);
  });

  test('the root keeps one empty cell', () => {
    const { grid } = removeCell(parse('<Grid>\n\n<Cell>\n\nA\n\n</Cell>\n\n</Grid>'), [0]);
    expect(flat(grid)).toBe('<Grid>\n\n<Cell>\n\n</Cell>\n\n</Grid>');
  });
});

describe('removeCells', () => {
  test('cells of one row go together, and their tracks with them', () => {
    const row = parse(
      '<Grid cols="2fr 1fr 3fr">\n\n<Cell>\n\nA\n\n</Cell>\n\n<Cell>\n\nB\n\n</Cell>\n\n<Cell>\n\nC\n\n</Cell>\n\n</Grid>',
    );
    const removed = removeCells(row, [[2], [0]]);
    expect(formatTracks(removed.grid.cols)).toBe('1');
    expect(removed.grid.cells.map((cell) => cell.content)).toEqual(['B']);
    expect(removed.path).toEqual([0]);
  });

  test('every cell of a nested grid takes the cell around it with them', () => {
    const { grid, path } = removeCells(parse(NESTED), leafPaths(parse(NESTED)).slice(1));
    expect(flat(grid)).toBe('<Grid cols="2fr">\n\n<Cell>\n\n# Title\n\n</Cell>\n\n</Grid>');
    expect(path).toEqual([0]);
  });

  test('a cell is still found after the grid around it folds', () => {
    // The second cell holds two rows, the first of them split into two columns.
    const rows = splitCell(parse(TWO), [1], 'rows', 2);
    const nested = splitCell(setCellContent(rows.grid, [1, 1], 'Z'), [1, 0], 'cols', 2);
    const start = setCellContent(nested.grid, [1, 0, 1], 'Y');
    expect(leafPaths(start)).toEqual([[0], [1, 0, 0], [1, 0, 1], [1, 1]]);
    // Taking out the second row folds its grid away, which moves the columns up a level.
    const { grid } = removeCells(start, [
      [1, 0, 1],
      [1, 1],
    ]);
    expect(leafPaths(grid).map((path) => cellAt(grid, path)?.content)).toEqual(['A', 'B']);
  });
});

describe('tracks of a grid', () => {
  test('two shares trade what they had between them', () => {
    const grid = resizeTracks(parse('<Grid cols="1fr 1fr 2fr">\n\n</Grid>'), [], 'cols', 0, [300, 100]);
    expect(formatTracks(grid.cols)).toBe('1.5fr 0.5fr 2fr');
  });

  test('a fitted or explicit track takes the measured size, and a share beside it is left to absorb it', () => {
    const grid = resizeTracks(parse('<Grid cols="auto 1fr 200px">\n\n</Grid>'), [], 'cols', 0, [320.4, 500]);
    expect(formatTracks(grid.cols)).toBe('320px 1fr 200px');
    expect(formatTracks(resizeTracks(grid, [], 'cols', 1, [400, 300]).cols)).toBe('320px 1fr 300px');
  });

  test('a run of tracks is sized together, the shares in it dividing what they had', () => {
    const grid = resizeTracks(parse('<Grid cols="1fr 1fr 1fr 3fr">\n\n</Grid>'), [], 'cols', 0, [50, 50, 200]);
    expect(formatTracks(grid.cols)).toBe('0.5fr 0.5fr 2fr 3fr');
    const mixed = resizeTracks(parse('<Grid cols="auto 1fr 1fr">\n\n</Grid>'), [], 'cols', 0, [66.6, 133.4, 300]);
    expect(formatTracks(mixed.cols)).toBe('67px 0.62fr 1.38fr');
  });

  test('an exact size keeps the boundary where it measures, in whole terms when the shares allow', () => {
    const two = parse('<Grid cols="2">\n\n</Grid>');
    const thirds = [233.3333, 466.6667];
    expect(formatTracks(resizeTracks(two, [], 'cols', 0, thirds).cols)).toBe('0.67fr 1.33fr');
    expect(formatTracks(resizeTracks(two, [], 'cols', 0, thirds, { exact: true }).cols)).toBe('1fr 2fr');
    expect(formatTracks(resizeTracks(two, [], 'cols', 0, [300, 400], { exact: true }).cols)).toBe('0.8571fr 1.1429fr');
  });

  test('a line every cell spans across is no boundary, and the tracks beside it are sized as one', () => {
    const grid = parse(
      '<Grid cols="3" rows="auto 1fr">\n\n<Cell colSpan="3">\n\nHead\n\n</Cell>\n\n' +
        '<Cell colSpan="2">\n\nWide\n\n</Cell>\n\n<Cell>\n\nOne\n\n</Cell>\n\n</Grid>',
    );
    // Only the line between "Wide" and "One" is seen, and only along the row they share.
    expect(trackBoundaries(grid, 'cols')).toEqual([
      { index: 1, tracks: { from: 0, to: 2 }, extents: [{ from: 1, to: 1 }] },
    ]);
    expect(trackBoundaries(grid, 'rows')).toEqual([
      { index: 0, tracks: { from: 0, to: 1 }, extents: [{ from: 0, to: 2 }] },
    ]);
  });

  test('each boundary sizes the tracks up to the boundaries either side of it', () => {
    const grid = parse(
      '<Grid cols="3">\n\n<Cell>\n\nA\n\n</Cell>\n\n<Cell>\n\nB\n\n</Cell>\n\n<Cell>\n\nC\n\n</Cell>\n\n</Grid>',
    );
    expect(trackBoundaries(grid, 'cols').map(({ index, tracks }) => ({ index, tracks }))).toEqual([
      { index: 0, tracks: { from: 0, to: 1 } },
      { index: 1, tracks: { from: 1, to: 2 } },
    ]);
    expect(trackBoundaries(grid, 'rows')).toEqual([]);
  });

  test('sizing an implied row writes the rows out', () => {
    const grid = setTrack(parse(NESTED), [], 'rows', 0, { unit: 'auto' });
    expect(formatTracks(grid.rows)).toBe('auto');
    const nested = setTrack(parse(NESTED), [1], 'rows', 1, { unit: 'px', value: 240 });
    expect(formatTracks(gridAt(nested, [1])?.rows ?? [])).toBe('auto 240px 1fr');
  });

  test('a cell in a column of rows stands in the columns of the grid around them', () => {
    const grid = parse(NESTED);
    expect(trackAt(grid, [1, 0], 'cols')).toEqual({ path: [], index: 1 });
    expect(trackAt(grid, [1, 2], 'rows')).toEqual({ path: [1], index: 2 });
    // Nothing divides the rows around the first cell, so its own grid answers.
    expect(trackAt(grid, [0], 'rows')).toEqual({ path: [], index: 0 });
    const track = trackAt(grid, [1, 0], 'cols');
    expect(track && formatTracks(distributeTracks(grid, track.path, 'cols').cols)).toBe('2');
  });

  test('distributing makes every track even', () => {
    const grid = distributeTracks(parse(NESTED), [1], 'rows');
    expect(formatTracks(gridAt(grid, [1])?.rows ?? [])).toBe('3');
    expect(cellAt(grid, [1, 0])?.content).toBe('![logo](logo.png)');
  });
});
