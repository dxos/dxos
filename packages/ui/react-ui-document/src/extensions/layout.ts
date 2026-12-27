//
// Copyright 2026 DXOS.org
//

import { Wordgard } from 'wordgard/editor';
import { type GardState } from 'wordgard/state';

/** Inline padding that centres a column of at most 50rem, `gutter` from each side, with a 1rem inset for the text. */
const column = (gutter: string) => `calc((100% - min(50rem, 100% - ${gutter})) / 2 + 1rem)`;

/**
 * Lays the text out as a markdown document is: a centred column at most 50rem wide with a margin either side.
 * The column is padding, never a margin: Wordgard positions its cursor from `wg-content`'s edge inside `wg-scroller`.
 * The selector names the scroller so it outranks the default theme's padding whatever order the themes mount in;
 * it has no `&`, which style-mod would replace with the at-rule inside `@media`.
 */
export const documentLayout = (): GardState.Extension => [
  Wordgard.contentAttributes.of({ class: 'dx-container-type-inline-size' }),
  Wordgard.theme({
    'wg-scroller > wg-content': {
      paddingBlock: '0.75rem',
      paddingInline: column('4rem'),
    },
    '@media (pointer: coarse)': {
      'wg-scroller > wg-content': {
        paddingInline: column('2rem'),
      },
    },
  }),
];
