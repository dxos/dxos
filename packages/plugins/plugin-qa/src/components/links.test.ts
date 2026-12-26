//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { webPage } from './links.ts';

describe('webPage', () => {
  test('lets only a web page through', ({ expect }) => {
    expect(webPage('https://dx.pub/demo/qa/')).toBe('https://dx.pub/demo/qa/');
    for (const url of ['javascript:alert(1)', 'http://dx.pub/demo/', 'not an address', undefined]) {
      expect(webPage(url)).toBeUndefined();
    }
  });
});
