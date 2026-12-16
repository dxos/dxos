//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { formatGridTracks, gridCellKey, gridLines } from '@dxos/react-ui-grid-layout/model';

import { normalizeTemplate } from '../template/index.ts';
import { LAYOUTS } from './frontmatter.ts';
import { IMAGE_REGION, gridTemplate, layoutRegions, layoutTemplate } from './layout-templates.ts';
import { layRegions, leadingRegionKey, mergedPlacement } from './regions.ts';
import { LAYOUT_SLOTS } from './slots.ts';

describe('layout templates', () => {
  test('every layout but none is a template that stands as written', ({ expect }) => {
    for (const layout of LAYOUTS) {
      const template = layoutTemplate(layout);
      if (layout === 'none') {
        expect(template).toBeUndefined();
        continue;
      }
      expect(template?.name).toBe(layout);
      // Nothing is dropped or renamed when the template is read as data: no cell overlaps or shares a name.
      expect(normalizeTemplate(template)).toBe(template);
    }
  });

  test('a layout’s regions are its slots, with the first in reading order first', ({ expect }) => {
    for (const [layout, slots] of Object.entries(LAYOUT_SLOTS)) {
      const template = LAYOUTS.filter((name) => name === layout).map((name) => layoutTemplate(name))[0];
      expect(template?.cells.map(gridCellKey)).toEqual(slots);
    }
    expect(layoutTemplate('image-left')?.cells.map(gridCellKey)).toEqual([IMAGE_REGION, 'default']);
  });

  test('margins and gaps are tracks, at the sizes the slide theme pads and spaces by', ({ expect }) => {
    const twoCols = layoutTemplate('two-cols');
    expect(formatGridTracks(twoCols?.cols ?? [])).toBe('10rem 1fr 4rem 1fr 10rem');
    expect(formatGridTracks(twoCols?.rows ?? [])).toBe('4rem 1fr 4rem');
    expect(twoCols && gridLines(twoCols, 'cols')).toEqual([0, 160, 1248, 1312, 2400, 2560]);
    const threeCols = layoutTemplate('three-cols');
    expect(threeCols && gridLines(threeCols, 'cols')).toEqual([0, 160, 864, 928, 1632, 1696, 2400, 2560]);
    expect(formatGridTracks(layoutTemplate('two-cols-header')?.rows ?? [])).toBe('4rem 8rem 2rem 1fr 4rem');
  });

  test('the columns of a layout start at the top, with or without bleed', ({ expect }) => {
    const columns = [
      layoutTemplate('two-cols'),
      layoutTemplate('two-cols', 'left'),
      layoutTemplate('two-cols', 'right'),
      layoutTemplate('three-cols'),
      layoutTemplate('two-cols-header'),
      layoutTemplate('two-by-two'),
    ];
    expect(columns.flatMap((template) => template?.cells.map((cell) => cell.align) ?? [])).toEqual(
      columns.flatMap((template) => template?.cells.map(() => undefined) ?? []),
    );
    // What is said beside a picture stays centred against it.
    expect(layoutTemplate('image-left')?.cells.map((cell) => cell.align)).toEqual([undefined, 'center']);
  });

  test('bleed takes a column to the page’s edge, and the others keep the lines they had', ({ expect }) => {
    const plain = layoutTemplate('two-cols');
    const left = layoutTemplate('two-cols', 'left');
    const right = layoutTemplate('two-cols', 'right');
    expect(left && gridLines(left, 'cols')).toEqual([0, 1248, 1312, 2400, 2560]);
    expect(right && gridLines(right, 'cols')).toEqual([0, 160, 1248, 1312, 2560]);
    expect(left?.cells[0]).toMatchObject({ name: 'default', col: 0, row: 0, rowSpan: 3 });
    expect(right?.cells[1]).toMatchObject({ name: 'right', col: 3, row: 0, rowSpan: 3 });
    expect(plain?.cells.map(gridCellKey)).toEqual(left?.cells.map(gridCellKey));

    const third = layoutTemplate('three-cols', 'left');
    const even = layoutTemplate('three-cols');
    // The columns are as wide as they are without bleed: a third of the page less its two gaps.
    expect(third && gridLines(third, 'cols').map(Math.round)).toEqual([0, 811, 875, 1685, 1749, 2400, 2560]);
    expect(even && gridLines(even, 'cols').length).toBe(8);
  });

  test('a grid template is even cells under a title, named by column and row, with a gap between each two', ({
    expect,
  }) => {
    const template = gridTemplate({ name: 'cards', cols: [1, 2], rows: [1, 1], title: 8, align: 'center' });
    expect(normalizeTemplate(template)).toBe(template);
    expect(formatGridTracks(template.cols)).toBe('10rem 1fr 4rem 2fr 10rem');
    expect(formatGridTracks(template.rows)).toBe('4rem 8rem 2rem 1fr 4rem 1fr 4rem');
    expect(template.cells.map(gridCellKey)).toEqual(['default', 'a1', 'b1', 'a2', 'b2']);
    expect(leadingRegionKey(template)).toBe('default');
    expect(template.cells[0]).toMatchObject({ col: 1, row: 1, colSpan: 3 });
    expect(template.cells[4]).toMatchObject({ col: 3, row: 5, align: 'center' });
    expect(mergedPlacement(template, ['a1', 'b1'])).toEqual({ col: 1, row: 3, colSpan: 3, rowSpan: 1 });

    // A grid of a stated height stands in the middle of the space under the title.
    const centred = gridTemplate({ name: 'row', cols: [1, 1], rows: [1, 3], title: 8, gap: 2, block: 42 });
    expect(formatGridTracks(centred.rows)).toBe('4rem 8rem 1rem 1fr 10rem 2rem 30rem 1fr 4rem');
    expect(centred.cells.map(({ row }) => row)).toEqual([1, 4, 4, 6, 6]);
    expect(normalizeTemplate(centred)).toBe(centred);

    // With no title, the first cell of the grid is what an unmarked slide fills.
    const bare = gridTemplate({ name: 'grid', cols: [1, 1, 1], rows: [1] });
    expect(formatGridTracks(bare.rows)).toBe('4rem 1fr 4rem');
    expect(leadingRegionKey(bare)).toBe('a1');
  });

  test('what a slide says before any marker, and under ::left:: where no region has that name, is the default region’s', ({
    expect,
  }) => {
    const regions = [{ keys: [] }, { keys: ['left'] }, { keys: ['right'] }];
    const keys = (layout: 'two-cols' | 'two-cols-header') => {
      const template = layoutTemplate(layout);
      return template && layoutRegions(template, regions).map((region) => region.keys.join('+'));
    };
    expect(keys('two-cols')).toEqual(['', 'default', 'right']);
    expect(keys('two-cols-header')).toEqual(['', 'left', 'right']);
    // The picture's cell comes first on the page, and still takes nothing the slide says.
    const pictured = layoutTemplate('image-left');
    expect(pictured && leadingRegionKey(pictured)).toBe('default');
    expect(pictured && layRegions(pictured, [{ keys: [], content: 'Said' }]).boxes.map((box) => box.parts)).toEqual([
      [],
      ['Said'],
    ]);
  });
});
