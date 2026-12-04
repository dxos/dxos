//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import { useObject, useObjectValue } from '@dxos/echo-react';
import { type Template } from '@dxos/react-ui-slides/dialect';

import { Presentation } from '#types';

/**
 * The page a slide is laid out on, as the renderer takes it: undefined where the slide names none (its frontmatter's
 * layout then lays it out), while the page is loading, or where what is stored is not a page that can be drawn.
 */
export const useSlideTemplate = (slide: Presentation.Slide | undefined): Template | undefined => {
  const [template] = useObject(slide, 'template');
  const page = useObjectValue(template);
  return useMemo(() => (page ? Presentation.getPage(page) : undefined), [page]);
};
