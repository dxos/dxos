//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { getScriptRuntimeUrl } from './runtime-url.ts';

describe('getScriptRuntimeUrl', () => {
  test('resolves under the EDGE origin with or without a trailing slash', ({ expect }) => {
    expect(getScriptRuntimeUrl('https://dev.dxos.network')).toBe('https://dev.dxos.network/compute/script-runtime/');
    expect(getScriptRuntimeUrl('https://dev.dxos.network/')).toBe('https://dev.dxos.network/compute/script-runtime/');
    expect(getScriptRuntimeUrl('http://localhost:8787')).toBe('http://localhost:8787/compute/script-runtime/');
  });
});
