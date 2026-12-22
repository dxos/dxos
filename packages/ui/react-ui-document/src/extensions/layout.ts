//
// Copyright 2026 DXOS.org
//

import { Wordgard } from 'wordgard/editor';

import { documentSlots } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

/**
 * Lays the text out as a markdown document is: a centred column at most 50rem wide with a margin either side.
 * The theme's own inline padding is cleared so the column is as wide as the markdown editor's.
 */
export const documentLayout = () =>
  Wordgard.contentAttributes.of({ class: mx(documentSlots?.content?.className, 'px-0!') });
