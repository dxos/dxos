//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Ontology from '../../Ontology.ts';
import { type AnalyzeContext } from './common.ts';
import { analyzeTypeScript } from './typescript.ts';

const analyze = (path: string, lines: readonly string[]) => {
  const context: AnalyzeContext = {
    root: '/repo',
    path,
    source: lines.join('\n'),
    mtime: 0,
    packageOf: () => '@fixture/lib',
    resolve: (_from, specifier) => (specifier.startsWith('./') ? `/repo/src/${specifier.slice(2)}` : undefined),
  };
  return analyzeTypeScript(context);
};

describe('suites', () => {
  test('each test records what its lines use, its own describe/test calls left out', ({ expect }) => {
    const document = analyze('src/Box.test.ts', [
      "import { describe, expect, test } from 'vitest';",
      "import { Box, open } from './Box.ts';",
      '',
      "describe('Box', () => {",
      "  test('opens', () => {",
      '    expect(open(new Box())).toBe(true);',
      '  });',
      "  test('is empty', () => {",
      '    expect(new Box().size).toBe(0);',
      '  });',
      '});',
    ]);
    const tests = Schema.decodeUnknownSync(Schema.Array(Ontology.TestFact))(JSON.parse(document.tests ?? '[]'));
    const names = (uses: readonly string[] | undefined) => uses?.map((iri) => iri.slice(iri.lastIndexOf('#') + 1));
    const [group] = tests;
    expect(names(group.children?.[0].uses)).toEqual(['expect', 'open', 'Box']);
    expect(names(group.children?.[1].uses)).toEqual(['expect', 'Box']);
    expect(names(group.uses)).toEqual(['expect', 'open', 'Box']);
  });

  test('a test file records its groups and tests as the runner nests them, modifiers and tables included', ({
    expect,
  }) => {
    const document = analyze('src/Tree.test.ts', [
      "import { describe, test } from 'vitest';",
      '',
      "describe('Tree', () => {",
      "  test('opens', () => {",
      "    test('not a test: declared inside one', () => {});",
      '  });',
      '',
      "  describe.concurrent('search', () => {",
      "    it.each([1, 2])(`finds ${'$0'}`, () => {});",
      "    test.skip('ranks', () => {});",
      '  });',
      '});',
      '',
      "test('top', () => {});",
    ]);
    const tests = Schema.decodeUnknownSync(Schema.Array(Ontology.TestFact))(JSON.parse(document.tests ?? '[]'));
    expect(tests).toEqual([
      {
        kind: 'describe',
        name: 'Tree',
        line: 3,
        endLine: 12,
        children: [
          { kind: 'test', name: 'opens', line: 4, endLine: 6 },
          {
            kind: 'describe',
            name: 'search',
            line: 8,
            endLine: 11,
            children: [
              { kind: 'test', name: "finds ${'$0'}", line: 9, endLine: 9 },
              { kind: 'test', name: 'ranks', line: 10, endLine: 10 },
            ],
          },
        ],
      },
      { kind: 'test', name: 'top', line: 14, endLine: 14 },
    ]);
    expect(document.stories).toBeUndefined();
  });

  test('a story module records each named value export as a story, and the title and component its meta gives', ({
    expect,
  }) => {
    const document = analyze('src/Card.stories.tsx', [
      "import { type Meta } from '@storybook/react';",
      "import { Card } from './Card.tsx';",
      '',
      'export type StoryProps = { flow: boolean };',
      '',
      'const meta = {',
      "  title: 'ui/Card',",
      '  component: Card,',
      '} satisfies Meta<typeof Card>;',
      '',
      'export default meta;',
      '',
      'export const Default = {};',
      '',
      'export function Down() {',
      '  return null;',
      '}',
      '',
      'const Empty = {};',
      'export { Empty };',
    ]);
    expect(JSON.parse(document.stories ?? '[]')).toEqual([
      { name: 'Default', line: 13, endLine: 13 },
      { name: 'Down', line: 15, endLine: 17 },
      { name: 'Empty', line: 19, endLine: 19 },
    ]);
    expect(document.storyTitle).toBe('ui/Card');
    expect(document.storyComponent).toBe('Card');
    expect(document.tests).toBeUndefined();
  });

  test('a module that is neither records neither', ({ expect }) => {
    const document = analyze('src/Card.tsx', ["test('x', () => {});", 'export const A = 1;']);
    expect([document.tests, document.stories]).toEqual([undefined, undefined]);
  });
});
