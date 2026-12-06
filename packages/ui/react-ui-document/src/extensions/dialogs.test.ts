//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { isSafeLinkUrl } from './dialogs.ts';

describe('isSafeLinkUrl', () => {
  test('web, mail and relative links are allowed', ({ expect }) => {
    expect(isSafeLinkUrl('https://dxos.org')).toBe(true);
    expect(isSafeLinkUrl('http://dxos.org/a?b=c')).toBe(true);
    expect(isSafeLinkUrl('mailto:hello@dxos.org')).toBe(true);
    expect(isSafeLinkUrl('/docs')).toBe(true);
  });

  test('links that run script are refused', ({ expect }) => {
    expect(isSafeLinkUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeLinkUrl(' JavaScript:alert(1)')).toBe(false);
    expect(isSafeLinkUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeLinkUrl('vbscript:msgbox(1)')).toBe(false);
  });
});
