//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { addGridCell } from '@dxos/react-ui-grid-layout/model';

import { type Template, makeTemplate } from '../template/index.ts';
import { parseSlide } from './parse.ts';
import {
  type PlacedRegion,
  joinPlacedRegions,
  joinRegions,
  layRegions,
  mergedPlacement,
  placeRegions,
  setRegionContent,
  splitPlacedRegion,
  splitRegions,
  toRegions,
  trimBlankLines,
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
    // A marker written twice starts two regions, each where it was written.
    expect(parts.regions).toEqual([
      { keys: [], content: '# Title' },
      { keys: ['left'], content: 'One' },
      { keys: ['right'], content: 'Three' },
      { keys: ['left'], content: 'Two' },
    ]);
    expect(boxes(placeRegions(page(), parts.regions).placed).find(([key]) => key === 'left')?.[2]).toBe('One\n\nTwo');
  });

  test('what is written for one box is placed in the order written, as the slide is drawn', ({ expect }) => {
    const slide = ['::left::', 'One', '', '::left+middle::', 'Both', '', '::left::', 'Also'].join('\n');
    const { placed } = placeRegions(page(), splitRegions(slide).regions);
    expect(boxes(placed).find(([key]) => key === 'left+middle')?.[2]).toBe('One\n\nBoth\n\nAlso');
    // The renderer lays the same fragments in the same order.
    const drawn = layRegions(
      page(),
      parseSlide(slide).regions.map(({ keys }, index) => ({ keys, content: index })),
    );
    expect(drawn.boxes.find(({ keys }) => keys.length === 2)?.parts).toEqual([1, 2, 3]);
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

  test('a marker inside a written grid is the grid\u2019s text, and writing a region leaves the grid whole', ({
    expect,
  }) => {
    const template = page();
    const grid = ['<Grid cols="2">', '  <Cell>', '  ::right::', '  </Cell>', '  <Cell>', 'Two', '  </Cell>', '</Grid>'];
    const slide = ['# Title', '', ...grid, '', '::right::', 'Three'].join('\n');
    const parts = splitRegions(slide);
    expect(parts.regions).toEqual([
      { keys: [], content: ['# Title', '', ...grid].join('\n') },
      { keys: ['right'], content: 'Three' },
    ]);
    // The text is split where the slide is drawn apart, and nowhere else.
    expect(parseSlide(slide).regions.map(({ keys }) => keys)).toEqual(parts.regions.map(({ keys }) => keys));

    const { placed, unplaced } = placeRegions(template, parts.regions);
    const written = joinRegions({
      ...parts,
      regions: toRegions(template, { placed: setRegionContent(placed, 'right', 'Other'), unplaced }),
    });
    expect(written).toBe(['# Title', '', ...grid, '', '::right::', '', 'Other', ''].join('\n'));
  });

  test('a marker is one the slide is drawn apart at, with or without blank lines around it', ({ expect }) => {
    const keys = (slide: string) => splitRegions(slide).regions.map(({ keys }) => keys.join('+'));
    const drawn = (slide: string) => parseSlide(slide).regions.map(({ keys }) => keys.join('+'));
    const slides = [
      // On a line of its own, indented or not, between any two blocks.
      '# Title\n::left::\nOne\n::right::\nThree',
      '- one\n- two\n::left::\n> Quoted\n   ::right::\nThree',
      // Inside a block it is that block's text: a cell, a box, a list item.
      '<Grid>\n<Cell>\n::left::\n</Cell>\n</Grid>\n::right::\nThree',
      '<Grid>\n  <Cell>\n    <Grid>\n      <Cell>\n      ::left::\n      </Cell>\n    </Grid>\n  </Cell>\n</Grid>',
      '<Box>\n\n::left::\n\n</Box>\n\n::right::\n\nThree',
      '- one\n  ::left::\n\n::right::\nThree',
      // A tag that is never closed holds nothing, so a marker after it starts a region.
      '<Grid>\n::left::\nOne',
    ];
    for (const slide of slides) {
      expect(keys(slide), slide).toEqual(drawn(slide));
    }
    expect(slides.map(keys)).toEqual([
      ['', 'left', 'right'],
      ['', 'left', 'right'],
      ['', 'right'],
      [''],
      ['', 'right'],
      ['', 'right'],
      ['', 'left'],
    ]);
  });

  test('a region keeps the indentation of its first line, and loses only the blank lines around it', ({ expect }) => {
    expect(trimBlankLines('\n  \n    code\n\ntext  \n\n')).toBe('    code\n\ntext');
    expect(trimBlankLines('   \n')).toBe('');
    const slide = '::left::\n\n    code\n\n::right::\n\nThree\n';
    expect(splitRegions(slide).regions[1]).toEqual({ keys: ['left'], content: '    code' });
    expect(joinRegions(splitRegions(slide))).toBe(slide);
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
      ['left+middle', '1 1 2 2', 'Apart\n\nBoth\n\nAlso'],
      ['right', '3 1 1 2', ''],
      ['footer', '1 3 3 1', ''],
    ]);
    expect(joinRegions({ frontmatter: '', notes: '', regions: toRegions(template, { placed, unplaced }) })).toBe(
      '::left+middle::\n\nApart\n\nBoth\n\nAlso\n\n::aside::\n\nNowhere\n',
    );
  });

  test('every fragment written for a joined box is drawn in it, in the order written', ({ expect }) => {
    const template = page();
    // The renderer lays each marker's text on its own, so two markers for one box are two fragments.
    const twice = placeRegions(template, [
      { keys: ['left', 'middle'], content: 'One' },
      { keys: ['right'], content: 'Three' },
      { keys: ['middle', 'left'], content: 'Two' },
    ]);
    expect(twice.issues).toEqual([]);
    expect(boxes(twice.placed).slice(1, 3)).toEqual([
      ['left+middle', '1 1 2 2', 'One\n\nTwo'],
      ['right', '3 1 1 2', 'Three'],
    ]);

    // What is said before any marker stays ahead of a later fragment that joins the leading cell.
    const led = placeRegions(template, [
      { keys: [], content: 'Lead' },
      { keys: ['title', 'left', 'middle', 'right'], content: 'All' },
    ]);
    expect(led.issues).toEqual([]);
    expect(boxes(led.placed)[0]).toEqual(['title+left+middle+right', '1 0 3 3', 'Lead\n\nAll']);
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
