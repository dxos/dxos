//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { markdownHighlightStyle } from './highlight.ts';

describe('markdownHighlightStyle', () => {
  test('leaves the size of headings to headingSize, which would otherwise compound with it', ({ expect }) => {
    expect(rules()).not.toContain('font-size');
    expect(rules()).toContain('line-height');
  });

  test('fixedHeight leaves headings at the body text size', ({ expect }) => {
    expect(rules(true)).not.toContain('font-size');
    expect(rules(true)).not.toContain('line-height');
  });

  test('is built once per variant', ({ expect }) => {
    expect(markdownHighlightStyle({ fixedHeight: true })).toBe(markdownHighlightStyle({ fixedHeight: true }));
    expect(markdownHighlightStyle()).toBe(markdownHighlightStyle());
  });
});

const rules = (fixedHeight?: boolean) => markdownHighlightStyle({ fixedHeight }).module?.getRules() ?? '';
