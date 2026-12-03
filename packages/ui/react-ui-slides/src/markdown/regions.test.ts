//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { addGridCell } from '@dxos/react-ui-grid-layout/model';

import { type Template, makeTemplate } from '../template/index.ts';
import {
  type PlacedRegion,
  joinPlacedRegions,
  joinRegions,
  mergedPlacement,
  placeRegions,
  setRegionContent,
  splitPlacedRegion,
  splitRegions,
  toRegions,
} from './regions.ts';

/** A header over three columns, over a footer: tracks `10rem 1fr 1fr 1fr 10rem` by `15rem 1fr 1fr 8rem`. */
const page = (): Template =>
  [
    { name: 'title', col: 1, row: 0, colSpan: 3, rowSpan: 1 },
    { name: 'left', col: 1, row: 1, colSpan: 1, rowSpan: 2 },
    { name: 'middle', col: 2, row: 1, colSpan: 1, rowSpan: 2 },
    { name: 'right', col: 3, row: 1, colSpan: 1, rowSpan: 2 },
    { name: 'footer', col: 1, row: 3, colSpan: 3, rowSpan: 1 },
  ].reduce((template, { name, ...placement }) => addGridCell(template, placement, name).grid, makeTemplate());

const boxes = (placed: readonly PlacedRegion[]) =>
  placed.map(({ keys, placement: { col, row, colSpan, rowSpan }, content }) => [
    keys.join('+'),
    `${col} ${row} ${colSpan} ${rowSpan}`,
    content,
  ]);

describe('regions', () => {
  test('a slide is split at its markers, and its frontmatter and notes are kept apart', ({ expect }) => {
    const slide = [
      '---',
      'template: three',
      '---',
      '',
      '# Title',
      '',
      '::left::',
      'One',
      '',
      '::right::',
      '',
      'Three',
      '',
      '::left::',
      'Two',
      '',
      '<!-- Say hello. -->',
    ].join('\n');
    const parts = splitRegions(slide);
    expect(parts.frontmatter).toBe('---\ntemplate: three\n---\n');
    expect(parts.notes).toBe('<!-- Say hello. -->');
    expect(parts.regions).toEqual([
      { keys: [], content: '# Title' },
      { keys: ['left'], content: 'One\n\nTwo' },
      { keys: ['right'], content: 'Three' },
    ]);
  });

  test('a marker inside fenced code is code, and a name a marker cannot carry is text', ({ expect }) => {
    const slide = ['Before', '', '```md', '::left::', '```', '', '::Left Side::', '', '::left+right::', 'Both'].join(
      '\n',
    );
    expect(splitRegions(slide).regions).toEqual([
      { keys: [], content: 'Before\n\n```md\n::left::\n```\n\n::Left Side::' },
      { keys: ['left', 'right'], content: 'Both' },
    ]);
  });

  test('written back, a slide reads the same and says the same', ({ expect }) => {
    const slide = '---\ntemplate: three\n---\n\n# Title\n\n::left::\n\nOne\n\n::middle+right::\n\n<!-- Note. -->\n';
    expect(joinRegions(splitRegions(slide))).toBe(slide);
    // A cell that says nothing has no marker; several joined keep theirs, since the marker is what joins them.
    expect(joinRegions({ frontmatter: '', notes: '', regions: [{ keys: ['left'], content: '' }] })).toBe('');
    expect(joinRegions({ frontmatter: '', notes: '', regions: [{ keys: [], content: 'Only' }] })).toBe('Only\n');
    const untidy = '# Title\n::left::\nOne\n\n\n::right::\n\n';
    expect(joinRegions(splitRegions(untidy))).toBe('# Title\n\n::left::\n\nOne\n');
    expect(joinRegions(splitRegions(joinRegions(splitRegions(untidy))))).toBe(joinRegions(splitRegions(untidy)));
  });

  test('regions stand in the cells they name, and the text before any marker in the first', ({ expect }) => {
    const { placed, issues, unplaced } = placeRegions(page(), splitRegions('# Title\n\n::right::\nThree').regions);
    expect(issues).toEqual([]);
    expect(unplaced).toEqual([]);
    expect(boxes(placed)).toEqual([
      ['title', '1 0 3 1', '# Title'],
      ['left', '1 1 1 2', ''],
      ['middle', '2 1 1 2', ''],
      ['right', '3 1 1 2', 'Three'],
      ['footer', '1 3 3 1', ''],
    ]);
  });

  test('cells are joined where they make a box of their own', ({ expect }) => {
    const template = page();
    expect(mergedPlacement(template, ['left', 'middle'])).toEqual({ col: 1, row: 1, colSpan: 2, rowSpan: 2 });
    // The box of the outer two columns lies over the middle one; the title and one column make no box at all.
    expect(mergedPlacement(template, ['left', 'right'])).toBeUndefined();
    expect(mergedPlacement(template, ['title', 'left'])).toBeUndefined();
    expect(mergedPlacement(template, ['left', 'nowhere'])).toBeUndefined();
    expect(mergedPlacement(template, ['title', 'left', 'middle', 'right'])).toEqual({
      col: 1,
      row: 0,
      colSpan: 3,
      rowSpan: 3,
    });

    const { placed, issues } = placeRegions(
      template,
      splitRegions('::middle+left::\nBoth\n\n::right::\nThree').regions,
    );
    expect(issues).toEqual([]);
    expect(boxes(placed)).toEqual([
      ['title', '1 0 3 1', ''],
      ['left+middle', '1 1 2 2', 'Both'],
      ['right', '3 1 1 2', 'Three'],
      ['footer', '1 3 3 1', ''],
    ]);
  });

  test('a region the template cannot place as written is reported, and nothing it says is lost', ({ expect }) => {
    const template = page();
    const slide = '::left+right::\nApart\n\n::left+middle::\nBoth\n\n::middle::\nAlso\n\n::aside::\nNowhere';
    const { placed, issues, unplaced } = placeRegions(template, splitRegions(slide).regions);
    expect(issues.map((issue) => issue.keys.join('+'))).toEqual(['left+right', 'middle', 'aside']);
    expect(unplaced).toEqual([{ keys: ['aside'], content: 'Nowhere' }]);
    expect(boxes(placed)).toEqual([
      ['title', '1 0 3 1', ''],
      ['left+middle', '1 1 2 2', 'Both\n\nApart\n\nAlso'],
      ['right', '3 1 1 2', ''],
      ['footer', '1 3 3 1', ''],
    ]);
    expect(joinRegions({ frontmatter: '', notes: '', regions: toRegions(template, { placed, unplaced }) })).toBe(
      '::left+middle::\n\nBoth\n\nApart\n\nAlso\n\n::aside::\n\nNowhere\n',
    );
  });

  test('a slide is edited by region: its text set, its cells joined and taken apart', ({ expect }) => {
    const template = page();
    const write = (placed: readonly PlacedRegion[]) =>
      joinRegions({ frontmatter: '', notes: '', regions: toRegions(template, { placed, unplaced: [] }) });
    const { placed } = placeRegions(template, splitRegions('# Title\n\n::left::\nOne\n\n::middle::\nTwo').regions);

    const typed = setRegionContent(placed, 'right', 'Three');
    expect(write(typed)).toBe('# Title\n\n::left::\n\nOne\n\n::middle::\n\nTwo\n\n::right::\n\nThree\n');
    expect(setRegionContent(typed, 'right', 'Three')).toEqual(typed);

    const joined = joinPlacedRegions(template, typed, ['middle', 'left']);
    expect(write(joined)).toBe('# Title\n\n::left+middle::\n\nOne\n\nTwo\n\n::right::\n\nThree\n');
    // One more cell joins the box that is there; cells that make no box are left as they were.
    const wider = joinPlacedRegions(template, joined, ['left', 'right']);
    expect(write(wider)).toBe('# Title\n\n::left+middle+right::\n\nOne\n\nTwo\n\nThree\n');
    expect(joinPlacedRegions(template, typed, ['left', 'right'])).toBe(typed);
    expect(joinPlacedRegions(template, typed, ['left'])).toBe(typed);

    const apart = splitPlacedRegion(template, wider, 'middle');
    expect(boxes(apart).slice(1, 4)).toEqual([
      ['left', '1 1 1 2', 'One\n\nTwo\n\nThree'],
      ['middle', '2 1 1 2', ''],
      ['right', '3 1 1 2', ''],
    ]);
    expect(splitPlacedRegion(template, typed, 'left')).toBe(typed);
  });

  test('a cell that holds a grid gives its place to that grid\u2019s cells, and regions join only within one grid', ({
    expect,
  }) => {
    /** A title over a cell that holds two cards with a gutter between them. */
    const template: Template = {
      ...makeTemplate({ cols: 1, rows: 1, footer: 0 }),
      cells: [
        { id: 'title', name: 'default', col: 1, row: 0, colSpan: 1, rowSpan: 1 },
        {
          id: 'cards',
          col: 1,
          row: 1,
          colSpan: 1,
          rowSpan: 1,
          grid: {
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
          },
        },
      ],
    };
    const laid = placeRegions(
      template,
      splitRegions('# Title\n\n::a1::\nOne\n\n::b1::\nTwo\n\n::cards::\nNo region').regions,
    );
    expect(laid.placed.map(({ keys, path }) => [keys.join('+'), path])).toEqual([
      ['default', []],
      ['a1', ['cards']],
      ['b1', ['cards']],
    ]);
    // The cell that holds the grid is no region: what is written for it is kept and reported.
    expect(laid.issues.map(({ keys }) => keys)).toEqual([['cards']]);
    expect(laid.unplaced.map(({ keys }) => keys)).toEqual([['cards']]);

    // Two cells of the inner grid make one box of it, over the gutter between them.
    expect(mergedPlacement(template, ['a1', 'b1'])).toEqual({ col: 0, row: 0, colSpan: 3, rowSpan: 1 });
    const joined = joinPlacedRegions(template, laid.placed, ['a1', 'b1']);
    expect(joined.map(({ keys, path }) => [keys.join('+'), path])).toEqual([
      ['default', []],
      ['a1+b1', ['cards']],
    ]);
    expect(splitPlacedRegion(template, joined, 'b1').map(({ keys, path }) => [keys.join('+'), path])).toEqual([
      ['default', []],
      ['a1', ['cards']],
      ['b1', ['cards']],
    ]);
    // Cells of different grids make no box, written or joined.
    expect(mergedPlacement(template, ['default', 'a1'])).toBeUndefined();
    expect(joinPlacedRegions(template, laid.placed, ['default', 'a1'])).toBe(laid.placed);
    const across = placeRegions(template, splitRegions('::default+a1::\nBoth').regions);
    expect(across.issues).toHaveLength(1);
    expect(across.placed[0].content).toBe('Both');
  });
});
