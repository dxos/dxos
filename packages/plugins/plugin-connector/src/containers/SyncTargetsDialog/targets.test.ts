//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { applyChanges, getUnlistedTargets, resolveChanges } from './targets.ts';

describe('resolveChanges', () => {
  test('saving without changes changes nothing', ({ expect }) => {
    expect(resolveChanges(availableTargets, new Map())).toEqual({ selected: [], stopped: [] });
  });

  test('names what the user added and stopped, listed or not', ({ expect }) => {
    const edits = new Map([
      ['a', false],
      ['b', true],
      ['archived', false],
    ]);
    expect(resolveChanges(availableTargets, edits)).toEqual({
      selected: [{ externalId: 'b', name: 'B' }],
      stopped: ['a', 'archived'],
    });
  });
});

describe('applyChanges', () => {
  test('selecting a bound target leaves no edit, so a binding removed before the save stays removed', ({ expect }) => {
    const bound = new Map([['a', 'A']]);
    const all = new Map(availableTargets.map(({ id }) => [id, true]));
    const edits = applyChanges(new Map([['a', false]]), bound, all);
    expect([...edits.keys()]).toEqual(['b', 'c']);
  });
});

describe('getUnlistedTargets', () => {
  test('names a target by its recorded label', ({ expect }) => {
    const bound = new Map([
      ['a', 'A'],
      ['archived', 'Old board'],
    ]);
    expect(getUnlistedTargets(availableTargets, bound)).toEqual([{ id: 'archived', name: 'Old board' }]);
  });
});

const availableTargets = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }));
