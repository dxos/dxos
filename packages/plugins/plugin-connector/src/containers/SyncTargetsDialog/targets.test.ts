//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { applyChanges, getUnlistedTargets, resolveTargets } from './targets.ts';

describe('resolveTargets', () => {
  test('saving without changes adds nothing, and leaves out nothing that could be bound by then', ({ expect }) => {
    expect(resolve(['a'])).toEqual([
      { externalId: 'a', name: 'A', keep: true },
      { externalId: 'b', name: 'B', keep: true },
      { externalId: 'c', name: 'C', keep: true },
    ]);
  });

  test('applies the changes over the bound targets', ({ expect }) => {
    const edits: [string, boolean][] = [
      ['a', false],
      ['b', true],
    ];
    expect(resolve(['a', 'c'], edits)).toEqual([
      { externalId: 'b', name: 'B' },
      { externalId: 'c', name: 'C', keep: true },
    ]);
  });

  test('selecting everything adds only what is not bound yet', ({ expect }) => {
    const edits = ['a', 'b', 'c', 'archived'].map((id): [string, boolean] => [id, true]);
    expect(resolve(['a', 'archived'], edits)).toEqual([
      { externalId: 'a', name: 'A', keep: true },
      { externalId: 'b', name: 'B' },
      { externalId: 'c', name: 'C' },
      { externalId: 'archived', name: 'archived', keep: true },
    ]);
  });

  test('keeps a bound target that is no longer listed, until the user stops it', ({ expect }) => {
    const archived = { externalId: 'archived', name: 'archived', keep: true };
    expect(resolve(['archived'])).toContainEqual(archived);
    expect(resolve(['archived'], [['archived', false]])).not.toContainEqual(archived);
  });
});

describe('applyChanges', () => {
  test('selecting a bound target leaves no edit, so a binding removed before the save stays removed', ({ expect }) => {
    const bound = new Map([['a', 'A']]);
    const all = new Map(availableTargets.map(({ id }) => [id, true]));
    const edits = applyChanges(new Map([['a', false]]), bound, all);
    expect([...edits.keys()]).toEqual(['b', 'c']);
    expect(resolveTargets({ availableTargets, bound: new Map(), edits })).toEqual([
      { externalId: 'a', name: 'A', keep: true },
      { externalId: 'b', name: 'B' },
      { externalId: 'c', name: 'C' },
    ]);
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

const resolve = (bound: string[], edits: [string, boolean][] = []) =>
  resolveTargets({
    availableTargets,
    bound: new Map(bound.map((id) => [id, undefined])),
    edits: new Map(edits),
  });
