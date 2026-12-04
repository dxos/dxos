//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { gridTemplate } from '@dxos/react-ui-slides/dialect';

import { type StoredPage, findTemplate, layoutName } from './templatesAtom.ts';

const page = gridTemplate({ name: 'page', cols: [1, 1], rows: [1] });
const PAGES: StoredPage[] = [
  { id: '01CARDS', name: 'Cards', page },
  { id: '01COVER', name: 'cover', page },
  { id: '01UNNAMED', page },
];

describe('findTemplate', () => {
  test('a layout names a kept page by its name, whatever its case, and an unnamed one by its id', ({ expect }) => {
    expect(findTemplate(PAGES, 'Cards')?.id).toBe('01CARDS');
    expect(findTemplate(PAGES, ' cards ')?.id).toBe('01CARDS');
    expect(findTemplate(PAGES, '01UNNAMED')?.id).toBe('01UNNAMED');
    expect(layoutName(PAGES[2])).toBe('01unnamed');
  });

  test('a layout names a kept page by its name as a slug, and the name as written still finds it', ({ expect }) => {
    const pages: StoredPage[] = [{ id: '01COPY', name: 'Two columns copy', page }];
    expect(layoutName(pages[0])).toBe('two-columns-copy');
    expect(findTemplate(pages, 'two-columns-copy')?.id).toBe('01COPY');
    expect(findTemplate(pages, 'Two columns copy')?.id).toBe('01COPY');
  });

  test('a kept page named after a built-in layout takes its place; other names find none', ({ expect }) => {
    expect(findTemplate(PAGES, 'cover')?.id).toBe('01COVER');
    expect(findTemplate(PAGES, 'two-cols')).toBeUndefined();
    expect(findTemplate(PAGES, undefined)).toBeUndefined();
  });
});
