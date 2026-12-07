//
// Copyright 2026 DXOS.org
//

import { parser } from '@lezer/markdown';
import { describe, test } from 'vitest';

import { MDL_TOKEN_STYLES, mdlTokens } from './fences.ts';

/** Each token as its text and class, in order. */
const tokens = (text: string) =>
  mdlTokens(text, parser.parse(text)).map(({ from, to, className }) => [text.slice(from, to), className]);

describe('mdlTokens', () => {
  test('colours the ticks, the header and the body of an mdl fence, and nothing in prose', ({ expect }) => {
    const text = [
      '# Tree',
      '',
      'kind: prose is not a field',
      '',
      '```mdl',
      'feature F1: Expand all',
      '  # why',
      '  req F1.1?: a | b  # note',
      '```',
    ].join('\n');
    expect(tokens(text)).toEqual([
      ['```mdl', 'cm-mdl-fence-tick'],
      ['feature', 'cm-mdl-block-feature'],
      ['F1', 'cm-mdl-block-id'],
      ['Expand all', 'cm-mdl-block-header'],
      ['# why', 'cm-mdl-comment'],
      ['req', 'cm-mdl-field'],
      ['F1.1', 'cm-mdl-block-id'],
      ['?', 'cm-mdl-punct'],
      [':', 'cm-mdl-punct'],
      ['|', 'cm-mdl-punct'],
      ['# note', 'cm-mdl-comment'],
    ]);
  });

  test('colours frontmatter and skips other fences and unknown block types', ({ expect }) => {
    const text = [
      '---',
      'id: org.dxos.x',
      '---',
      '',
      '```ts',
      'kind: 1',
      '```',
      '',
      '```mdl',
      'constructor X',
      '```',
    ].join('\n');
    expect(tokens(text)).toEqual([
      ['---', 'cm-mdl-fence-tick'],
      ['id', 'cm-mdl-field'],
      [':', 'cm-mdl-punct'],
      ['---', 'cm-mdl-fence-tick'],
      ['```mdl', 'cm-mdl-fence-tick'],
    ]);
    // Every class a token carries has a colour.
    expect(tokens(text).every(([, className]) => className in MDL_TOKEN_STYLES)).toBe(true);
  });
});
