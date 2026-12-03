//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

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
    const [first, ...rest] = block.grid.cells;
    const next = replaceGrid(content, block, { ...block.grid, cells: [{ ...first, content: '# Changed' }, ...rest] });
    expect(next).toBe(`# Slide\n\n${INDENTED.replace('# Title', '# Changed')}\n\nAfter`);
  });
});
