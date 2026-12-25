//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { medianOf } from '#model';

import { domainOf, heatOf } from './heat.ts';

describe('heat', () => {
  test('a row is compared with its own median, leaving out runs without a value', ({ expect }) => {
    expect(medianOf([undefined, 1, 100, 3])).toBe(3);
    expect(medianOf([2, 4])).toBe(3);
    expect(medianOf([undefined])).toBeUndefined();
  });

  test('longer is worse and shorter is better, and noise is neither', ({ expect }) => {
    expect(heatOf(115, 100, { unit: 'ms' })).toBe(0);
    expect(heatOf(130, 100, { unit: 'ms' })).toBe(-1);
    expect(heatOf(250, 100, { unit: 'ms' })).toBe(-3);
    expect(heatOf(60, 100, { unit: 'ms' })).toBe(2);
    expect(heatOf(5, 0, { unit: 'count' })).toBe(-3);
  });

  test('a score is compared by difference, and higher is better', ({ expect }) => {
    expect(heatOf(0.5, 1, { unit: 'ratio', direction: 'higher' })).toBe(-3);
    expect(heatOf(0.12, 0.1, { unit: 'ratio', direction: 'higher' })).toBe(0);
    expect(heatOf(1, 0.75, { unit: 'ratio', direction: 'higher' })).toBe(2);
  });

  test('the scale holds every value and leaves room around the typical one', ({ expect }) => {
    expect(domainOf([10, 10, 40], { unit: 'ms' })).toEqual([5, 40]);
    expect(domainOf([0.4], { unit: 'ratio' })).toEqual([0, 1]);
  });
});
