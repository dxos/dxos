//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { SelectionModel } from './selection.ts';

describe('SelectionModel', () => {
  test('keeps the selection when nothing subscribes to it', async ({ expect }) => {
    const selection = new SelectionModel({ mode: 'single' });
    selection.add('a');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(selection.getSelectedIds()).toEqual(['a']);
  });
});
