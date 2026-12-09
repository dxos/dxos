//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Protocol from '../workspace/Protocol.ts';
import { filterChoices, headChoices } from './compareChoices.ts';

const refs = new Protocol.Refs({
  current: 'feature',
  base: 'origin/main',
  branches: ['origin/main', 'origin/feature'],
  pulls: [{ number: 12, title: 'Add boxes', head: 'feature', base: 'main' }],
});

describe('compareChoices', () => {
  test('the working tree, then each open pull request, then each branch, all against the base', ({ expect }) => {
    const choices = headChoices(refs, 'origin/main');
    expect(choices.map((choice) => choice.id)).toEqual([
      'worktree',
      'pull:12',
      'head:origin/main',
      'head:origin/feature',
    ]);
    expect(choices[3].compare).toEqual({ _tag: 'Refs', base: 'origin/main', head: 'origin/feature' });
  });

  test('typing filters by name, and a number offers that pull request even when it is not open', ({ expect }) => {
    const choices = headChoices(refs, 'origin/main');
    expect(filterChoices(choices, 'feat', true).map((choice) => choice.id)).toEqual(['head:origin/feature']);
    expect(filterChoices(choices, '#12', true).map((choice) => choice.id)).toEqual(['pull:12']);
    expect(filterChoices(choices, '7', true)[0].compare).toEqual({ _tag: 'Pull', number: 7 });
    // The base picker lists branches only, so a number there is just text.
    expect(filterChoices(choices, '7', false)).toEqual([]);
  });
});
