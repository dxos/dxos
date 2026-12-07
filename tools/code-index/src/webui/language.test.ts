//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { languageOf } from './language.ts';

describe('languageOf', () => {
  test('every JavaScript and TypeScript module flavour is highlighted as its language', ({ expect }) => {
    expect(['a.ts', 'a.mts', 'a.cts', 'a.mjs', 'a.cjs', 'a.js'].map(languageOf)).toEqual([
      'typescript',
      'typescript',
      'typescript',
      'javascript',
      'javascript',
      'javascript',
    ]);
  });

  test('other files use Prism names, and an unknown or missing extension is plain text', ({ expect }) => {
    expect(['README.md', 'moon.yml', 'run.sh', 'LICENSE', 'x.unknown', undefined].map(languageOf)).toEqual([
      'markdown',
      'yaml',
      'bash',
      'text',
      'text',
      'text',
    ]);
  });
});
