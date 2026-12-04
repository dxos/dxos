//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { findTemplate, layoutName } from './Presentation.ts';

const PAGES = [{ id: '01CARDS', name: 'Cards' }, { id: '01COVER', name: 'cover' }, { id: '01UNNAMED' }];

describe('findTemplate', () => {
  test('a layout names a kept page by its name, whatever its case, and an unnamed one by its id', ({ expect }) => {
    expect(findTemplate(PAGES, 'Cards')?.id).toBe('01CARDS');
    expect(findTemplate(PAGES, ' cards ')?.id).toBe('01CARDS');
    expect(findTemplate(PAGES, '01UNNAMED')?.id).toBe('01UNNAMED');
    expect(layoutName(PAGES[2])).toBe('01unnamed');
  });

  test('a layout names a kept page by its name as a slug, and the name as written still finds it', ({ expect }) => {
    const pages = [{ id: '01COPY', name: 'Two columns copy' }];
    expect(layoutName(pages[0])).toBe('two-columns-copy');
    expect(findTemplate(pages, 'two-columns-copy')?.id).toBe('01COPY');
    expect(findTemplate(pages, 'Two columns copy')?.id).toBe('01COPY');
  });

  test('a kept page named after a built-in layout takes its place; other names find none', ({ expect }) => {
    expect(findTemplate(PAGES, 'cover')?.id).toBe('01COVER');
    expect(findTemplate(PAGES, 'two-cols')).toBeUndefined();
    expect(findTemplate(PAGES, undefined)).toBeUndefined();
  });

  test('a page whose name an earlier page already goes by, or that makes no slug, is named by its id', ({ expect }) => {
    const pages = [
      { id: '01FIRST', name: 'Cards' },
      { id: '01SECOND', name: 'cards!' },
      { id: '01KANJI', name: '日本語' },
    ];
    expect(pages.map((page) => layoutName(page, pages))).toEqual(['cards', '01second', '01kanji']);
    expect(pages.map((page) => findTemplate(pages, layoutName(page, pages))?.id)).toEqual(pages.map((page) => page.id));
    // A page not yet among them counts as after them.
    expect(layoutName({ id: '01NEW', name: 'Cards' }, pages)).toBe('01new');
  });

  test('a layout written as a page id still finds the page once the page sharing its name goes', ({ expect }) => {
    const pages = [
      { id: '01FIRST', name: 'Cards' },
      { id: '01SECOND', name: 'Cards' },
    ];
    const written = layoutName(pages[1], pages);
    expect(written).toBe('01second');
    expect(findTemplate(pages.slice(1), written)?.id).toBe('01SECOND');
    expect(findTemplate([{ ...pages[0], name: 'Other' }, pages[1]], written)?.id).toBe('01SECOND');
  });

  test('a page named after another page id is named by its own id, so each key names one page', ({ expect }) => {
    const pages = [
      { id: '01FIRST', name: '01SECOND' },
      { id: '01SECOND', name: '01SECOND!' },
    ];
    expect(pages.map((page) => layoutName(page, pages))).toEqual(['01first', '01second']);
    expect(pages.map((page) => findTemplate(pages, layoutName(page, pages))?.id)).toEqual(['01FIRST', '01SECOND']);
  });
});
