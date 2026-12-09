//
// Copyright 2026 DXOS.org
//

// @vitest-environment jsdom

import { classHighlighter } from '@lezer/highlight';
import { describe, test } from 'vitest';

import { languageOf } from './language.ts';
import { MDL_BLOCK, highlightCard } from './mdl.ts';

/** Every highlighted token's text and classes, in order. */
const tokens = (fragment: DocumentFragment | undefined) =>
  [...(fragment?.childNodes ?? [])]
    .filter((node): node is HTMLElement => node instanceof HTMLElement)
    .map((element) => [element.textContent ?? '', element.className] as const);

const SPEC = ['# Tree', '', 'Prose, `code`.', '', '```mdl', 'feature F1: Expand all', '  req F1.1: opens', '```'].join(
  '\n',
);

describe('highlightCard', () => {
  test('a spec colours its prose as Markdown and its mdl fences as the spec editor does', async ({ expect }) => {
    const language = languageOf('packages/plugins/plugin-tree/PLUGIN.mdl');
    expect(language).toBe('mdl');
    const lines = await highlightCard(SPEC, language, classHighlighter);
    expect(lines?.map((line) => line.textContent)).toEqual(SPEC.split('\n'));
    expect(
      tokens(lines?.[0])
        .map(([, classes]) => classes)
        .join(' '),
    ).toContain('tok-heading');
    expect(tokens(lines?.[4])).toEqual([['```mdl', 'cm-mdl-fence-tick']]);
    expect(tokens(lines?.[5])).toEqual([
      ['feature', 'cm-mdl-block-feature'],
      ['F1', 'cm-mdl-block-id'],
      ['Expand all', 'cm-mdl-block-header'],
    ]);
    expect(tokens(lines?.[6]).map(([text]) => text)).toEqual(['req', 'F1.1', ':']);
    // A token carries the colour itself: outside the editor nothing defines its class.
    const field = lines?.[6].querySelector('span');
    expect(field?.style.color).toBe('var(--color-blue-400)');
  });

  test('a block cut out of a spec is coloured as the fence it came from, with no fence lines of its own', async ({
    expect,
  }) => {
    const block = 'feature F1: Expand all\n  req F1.1: opens';
    const lines = await highlightCard(block, MDL_BLOCK, classHighlighter);
    expect(lines?.map((line) => line.textContent)).toEqual(block.split('\n'));
    expect(tokens(lines?.[0])).toEqual([
      ['feature', 'cm-mdl-block-feature'],
      ['F1', 'cm-mdl-block-id'],
      ['Expand all', 'cm-mdl-block-header'],
    ]);
  });

  test('any other language is highlighted by name', async ({ expect }) => {
    const lines = await highlightCard('const a = 1;', 'typescript', classHighlighter);
    expect(
      tokens(lines?.[0])
        .map(([, classes]) => classes)
        .join(' '),
    ).toContain('tok-keyword');
  });
});
