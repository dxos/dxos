//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Template, addTemplateCell, makeTemplate } from '../template/index.ts';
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
  ].reduce((template, { name, ...placement }) => addTemplateCell(template, placement, name).template, makeTemplate());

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
});
