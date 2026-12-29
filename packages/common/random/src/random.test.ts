//
// Copyright 2023 DXOS.org
//

import { describe, test } from 'vitest';

import { multiple, unique } from './util.ts';

describe('random', () => {
  test('multiple', ({ expect }) => {
    expect(multiple((i) => i, 5)).to.deep.eq([0, 1, 2, 3, 4]);
  });

  test('unique never repeats, even from a pool smaller than the demand', ({ expect }) => {
    const pool = ['Acme', 'Globex'];
    let calls = 0;
    const next = unique(() => pool[calls++ % pool.length]);
    const values = multiple(() => next(), 7);
    expect(new Set(values).size).to.eq(7);
    expect(values.slice(0, 2)).to.deep.eq(['Acme', 'Globex']);
    expect(values.every((value) => pool.some((name) => value.startsWith(name)))).to.eq(true);
  });
});
