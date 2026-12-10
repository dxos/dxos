//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as ExtractorLib from '@dxos/extractor-lib';

import { CONTACTS } from './contacts.ts';
import { SUMMARIES } from './summaries.ts';

/** The names a recipe imports from `@dxos/extractor-lib`. */
const extractorImports = (recipe: string): string[] =>
  [...recipe.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@dxos\/extractor-lib'/g)].flatMap(([, names]) =>
    names
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name.length > 0),
  );

describe('Inbox recipes', () => {
  test('import only what @dxos/extractor-lib exports', ({ expect }) => {
    for (const recipe of [CONTACTS, SUMMARIES]) {
      const names = extractorImports(recipe);
      expect(names.length).toBeGreaterThan(0);
      expect(names.filter((name) => !(name in ExtractorLib))).toEqual([]);
    }
  });

  test('contacts recipe reports why senders were turned down', ({ expect }) => {
    expect(extractorImports(CONTACTS)).toContain('contactRejection');
    expect(CONTACTS).toContain('Zero contacts is often the right answer');
  });

  test('summaries recipe does not depend on contacts', ({ expect }) => {
    expect(SUMMARIES).not.toContain('Filter.type(Person)');
    expect(extractorImports(SUMMARIES)).toContain('isAutomatedSender');
  });
});
