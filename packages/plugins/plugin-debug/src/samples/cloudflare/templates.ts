//
// Copyright 2026 DXOS.org
//

import { type Grid, type GridCell } from '@dxos/react-ui-grid-layout/model';
import { type Template, gridTemplate } from '@dxos/react-ui-slides/dialect';

const card = (id: string, col: number): GridCell => ({
  id,
  col,
  row: 0,
  colSpan: 1,
  rowSpan: 1,
  // A card alone in a cell takes the cell's height, so the cards of a row end on one line.
  classNames: '[&>article:only-child]:grow',
});

/** Three cards in a row with a gutter between two of them: a grid a cell of a page holds. */
const CARDS: Grid = {
  cols: [
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 2, role: 'gutter' },
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 2, role: 'gutter' },
    { unit: 'fr', value: 1 },
  ],
  rows: [{ unit: 'fr', value: 1 }],
  cells: [card('a1', 0), card('b1', 2), card('c1', 4)],
};

/** `page` with the cell `id` holding `grid` in place of content, under the name `holder`. */
const withGridIn = (page: Template, id: string, holder: string, grid: Grid): Template => ({
  ...page,
  cells: page.cells.map((cell) => (cell.id === id ? { ...cell, id: holder, grid } : cell)),
});

/**
 * The pages the deck's slides are laid out on where a named layout does not do: each a grid of named cells under
 * the slide's title, which a slide fills by cell (`::a1::`) and may join (`::a1+b1::`). A cell may hold a grid of its
 * own, whose cells a slide fills the same way.
 */
export const TEMPLATES = {
  // Seven cards in two rows of four; the slide joins the first two cells for the card that leads.
  'cards-4x2': gridTemplate({ name: 'Cards 4×2', cols: [1, 1, 1, 1], rows: [1, 1], gap: 2, fill: true }),
  // Three cards in a row, no taller than the longest needs, in the middle of the slide: the page has one cell under
  // its title, and that cell holds the row of cards as a grid of its own.
  'cards-3': withGridIn(
    gridTemplate({ name: 'Cards ×3', cols: [1], rows: [1], title: 8, gap: 2, block: 42 }),
    'a1',
    'cards',
    CARDS,
  ),
  // Four rows of a card and what is said of it.
  'rows-4': gridTemplate({
    name: 'Rows ×4',
    cols: [1, 2],
    rows: [1, 1, 1, 1],
    title: 8,
    gap: 2,
    block: 58,
    align: 'center',
    fill: true,
  }),
  // Five claims, each beside its evidence; a row is as tall as the lines it holds.
  'points-2x5': gridTemplate({ name: 'Points 2×5', cols: [1, 1], rows: [2, 3, 2, 3, 2], title: 8, gap: 1 }),
} as const satisfies Record<string, Template>;

export type TemplateName = keyof typeof TEMPLATES;
