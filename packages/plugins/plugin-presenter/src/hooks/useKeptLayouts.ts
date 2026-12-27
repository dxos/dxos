//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useEffect, useMemo } from 'react';

import { log } from '@dxos/log';

import { type StoredPage, templatesAtom } from '#deck';
import { Presentation } from '#types';

const NO_TEMPLATES = Atom.make<StoredPage[]>([]);

/** The pages each presentation was last seen with, shared so two open editors rewrite a renamed page's slides once. */
const seen = new WeakMap<Presentation.Presentation, readonly StoredPage[]>();

/**
 * Keeps each slide of `presentation` on its page while the page is renamed, from wherever the rename comes (the page
 * editor, the navtree, a properties form), by rewriting the slide's `layout:` as the page's key changes.
 */
export const useKeptLayouts = (presentation: Presentation.Presentation | undefined): void => {
  const stored = useAtomValue(
    useMemo(() => (presentation ? templatesAtom(presentation) : NO_TEMPLATES), [presentation]),
  );
  useEffect(() => {
    if (!presentation) {
      return;
    }
    const before = seen.get(presentation);
    seen.set(presentation, stored);
    if (before && before !== stored) {
      void Presentation.keepLayouts(presentation, before, stored).catch((error) => log.catch(error));
    }
  }, [presentation, stored]);
};
