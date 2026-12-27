//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { metricWidth, nameParts } from './columns.ts';

describe('metric columns', () => {
  test('a name breaks at a space or before a capital', () => {
    expect(nameParts('peak worker realm memory')).toEqual(['peak ', 'worker ', 'realm ', 'memory']);
    expect(nameParts('echoQueryRecomputes')).toEqual(['echo', 'Query', 'Recomputes']);
    expect(nameParts('total worker CPU')).toEqual(['total ', 'worker ', 'CPU']);
  });

  test('a column has room for its name in two lines, and a short name does not make it wider', () => {
    expect(metricWidth('cpu')).toBe(metricWidth('wall'));
    expect(metricWidth('peak worker realm memory')).toBe('realm memory'.length * 7 + 16);
    expect(metricWidth('peak worker realm memory')).toBeLessThan(metricWidth('unbreakablelongmetricname'));
  });
});
