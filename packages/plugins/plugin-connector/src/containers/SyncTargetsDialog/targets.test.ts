//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { resolveTargets } from './targets.ts';

const availableTargets = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }));

const resolve = (bound: string[], edits: [string, boolean][] = []) =>
  resolveTargets({
    availableTargets,
    bound: new Map(bound.map((id) => [id, undefined])),
    edits: new Map(edits),
  }).map(({ externalId }) => externalId);

describe('resolveTargets', () => {
  test('saving without changes keeps every bound target', ({ expect }) => {
    expect(resolve(['a', 'c'])).toEqual(['a', 'c']);
  });

  test('applies the changes over the bound targets', ({ expect }) => {
    expect(
      resolve(
        ['a', 'c'],
        [
          ['a', false],
          ['b', true],
        ],
      ),
    ).toEqual(['b', 'c']);
  });

  test('keeps a bound target that is no longer listed', ({ expect }) => {
    expect(resolve(['a', 'archived'], [['a', false]])).toEqual(['archived']);
  });
});
