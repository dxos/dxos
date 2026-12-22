//
// Copyright 2026 DXOS.org
//

import { Wordgard } from 'wordgard/editor';

import { documentSlots } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

/**
 * Lays the text out as a markdown document is: a centred column at most 50rem wide with a margin either side.
 * The theme's 1rem inline padding is kept so the text starts under the toolbar's first icon, as CodeMirror's does.
 */
export const documentLayout = () => Wordgard.contentAttributes.of({ class: mx(documentSlots?.content?.className) });
