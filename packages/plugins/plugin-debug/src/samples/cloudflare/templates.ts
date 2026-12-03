//
// Copyright 2026 DXOS.org
//

import { type Template, gridTemplate } from '@dxos/react-ui-slides/dialect';

/**
 * The pages the deck's slides are laid out on where a named layout does not do: each a grid of named cells under
 * the slide's title, which a slide fills by cell (`::a1::`) and may join (`::a1+b1::`).
 */
export const TEMPLATES = {
  // Seven cards in two rows of four; the slide joins the first two cells for the card that leads.
  'cards-4x2': gridTemplate({ name: 'Cards 4×2', cols: [1, 1, 1, 1], rows: [1, 1], gap: 2, fill: true }),
  // Three cards in a row, no taller than the longest needs, in the middle of the slide.
  'cards-3': gridTemplate({ name: 'Cards ×3', cols: [1, 1, 1], rows: [1], title: 8, gap: 2, block: 42, fill: true }),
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
