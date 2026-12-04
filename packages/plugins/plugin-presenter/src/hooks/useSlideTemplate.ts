//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import { type Template, frontmatterLayout } from '@dxos/react-ui-slides/dialect';

import { type StoredPage, findTemplate, templatesAtom } from '#deck';
import { type Presentation } from '#types';

/** Stands in for the pages of a slide with no presentation. */
const NO_TEMPLATES = Atom.make<StoredPage[]>([]);

/**
 * The page a slide is laid out on, as the renderer takes it: the one its presentation keeps under the name its
 * frontmatter's `layout:` gives; undefined where that names none (the built-in layout then lays it out).
 */
export const useSlideTemplate = (
  presentation: Presentation.Presentation | undefined,
  content: string | undefined,
): Template | undefined => {
  const pages = useAtomValue(
    useMemo(() => (presentation ? templatesAtom(presentation) : NO_TEMPLATES), [presentation]),
  );
  const layout = useMemo(() => (content ? frontmatterLayout(content) : undefined), [content]);
  return findTemplate(pages, layout)?.page;
};
