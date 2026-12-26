//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Markdown } from '#types';

describe('getChecks', () => {
  test('a document with no choice of its own follows the settings', ({ expect }) => {
    expect(Markdown.getChecks(undefined, undefined)).toEqual({ spelling: true, links: true, grammar: false });
    expect(Markdown.getChecks({}, { proofing: true, grammar: 'model' })).toEqual({
      spelling: true,
      links: true,
      grammar: true,
    });
    expect(Markdown.getChecks({}, { proofing: false, grammar: 'model' })).toEqual({
      spelling: false,
      links: false,
      grammar: false,
    });
  });

  test('each of a document’s choices overrides its own check only', ({ expect }) => {
    expect(Markdown.getChecks({ spellcheck: false }, { proofing: true, grammar: 'model' })).toEqual({
      spelling: false,
      links: true,
      grammar: true,
    });
    expect(Markdown.getChecks({ grammarCheck: false }, { proofing: true, grammar: 'model' })).toEqual({
      spelling: true,
      links: true,
      grammar: false,
    });
    expect(Markdown.getChecks({ spellcheck: true, grammarCheck: true }, { proofing: false, grammar: 'off' })).toEqual({
      spelling: true,
      links: false,
      grammar: true,
    });
  });
});
