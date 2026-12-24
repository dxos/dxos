//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { GardState } from 'wordgard/state';

import { createBasicExtensions } from './basic.ts';
import { objects } from './objects.ts';
import { matchSuggestion } from './suggestions.ts';

const TRIGGERS = ['/', '@'];

/** A state with the caret at the end of the paragraph. */
const createState = (html: string) => {
  const config = [createBasicExtensions(), objects()];
  const { doc } = GardState.create({ doc: html, config });
  // The end of the only paragraph's content.
  return GardState.create({ doc: html, selection: { anchor: doc.length - 1 }, config });
};

describe('matchSuggestion', () => {
  test('a trigger after a space', ({ expect }) => {
    expect(matchSuggestion(createState('<p>Hello @al</p>'), TRIGGERS)).toMatchObject({ trigger: '@', query: 'al' });
  });

  test('not inside a word', ({ expect }) => {
    expect(matchSuggestion(createState('<p>a/b</p>'), TRIGGERS)).toBeUndefined();
  });

  test('a marked trigger after a space', ({ expect }) => {
    expect(matchSuggestion(createState('<p>Hello <strong>@</strong></p>'), TRIGGERS)).toMatchObject({
      trigger: '@',
      query: '',
    });
  });

  test('not straight after a chip', ({ expect }) => {
    const chip = '<a href="echo:///dxos" data-object="link" data-label="DXOS"></a>';
    expect(matchSuggestion(createState(`<p>Hi ${chip}@</p>`), TRIGGERS)).toBeUndefined();
  });
});
