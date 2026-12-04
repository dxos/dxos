//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';

import { Obj } from '@dxos/echo';
import { type Template } from '@dxos/react-ui-slides/dialect';
import { isNonNullable } from '@dxos/util';

import { Presentation } from '#types';

/** A page a presentation keeps, as a picker lists it and the renderer draws it. */
export type StoredPage = { id: string; name?: string; page: Template };

/**
 * The pages a presentation keeps, in order, re-evaluated as one is added, edited or deleted; a deleted page, and one
 * that cannot be drawn, is left out. A family so every picker of a presentation shares one evaluation.
 */
export const templatesAtom = Atom.family((presentation: Presentation.Presentation): Atom.Atom<StoredPage[]> =>
  Atom.make((get) =>
    (get(Obj.atomProperty(presentation, 'templates')) ?? [])
      .map((ref): StoredPage | undefined => {
        const stored = get(Obj.atom(ref));
        const page = stored && Presentation.getPage(stored);
        return stored && page ? { id: stored.id, name: stored.name, page } : undefined;
      })
      .filter(isNonNullable),
  ),
);

/** How a slide's `layout:` names a kept page: by its name, else (for a page with none) by its id. */
export const layoutName = (page: Pick<StoredPage, 'id' | 'name'>): string => page.name?.trim() || page.id;

/**
 * The kept page a slide's `layout:` names, matched without regard to case, so a page named after a built-in layout
 * (as an edited copy of one is) takes that layout's place.
 */
export const findTemplate = (pages: readonly StoredPage[], layout: string | undefined): StoredPage | undefined => {
  const wanted = layout?.trim().toLowerCase();
  return wanted ? pages.find((page) => layoutName(page).toLowerCase() === wanted) : undefined;
};
