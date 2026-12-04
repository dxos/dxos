//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import { Obj } from '@dxos/echo';
import { toSlug } from '@dxos/react-ui-grid-layout/model';
import { type Template, frontmatterLayout } from '@dxos/react-ui-slides/dialect';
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

/**
 * How a slide's `layout:` names a kept page: its name as a slug (`Two columns copy` is `two-columns-copy`), else, for
 * a page with none, its id as one.
 */
export const layoutName = (page: Pick<StoredPage, 'id' | 'name'>): string => toSlug(page.name ?? '') || toSlug(page.id);

/**
 * The kept page a slide's `layout:` names, matched as a slug, so `layout:` written as the page's name still finds it,
 * and a page named after a built-in layout (as an edited copy of one is) takes that layout's place.
 */
export const findTemplate = (pages: readonly StoredPage[], layout: string | undefined): StoredPage | undefined => {
  const wanted = toSlug(layout ?? '');
  return wanted ? pages.find((page) => layoutName(page) === wanted) : undefined;
};

/**
 * The page a slide's markdown is laid out on among those `presentation` keeps, read from `registry` when it is asked
 * for, so an editor that holds the reader is not rebuilt as pages are edited; undefined for a built-in layout.
 */
export const keptTemplate =
  (registry: Registry.AtomRegistry, presentation: Presentation.Presentation | undefined) =>
  (content: string): Template | undefined =>
    presentation
      ? findTemplate(registry.get(templatesAtom(presentation)), frontmatterLayout(content))?.page
      : undefined;
