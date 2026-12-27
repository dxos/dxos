//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { findTests } from './source.ts';

const titlesOf = (text: string, file = 'a.test.ts') => findTests(file, text)?.map(({ titles }) => titles.join(' › '));

describe('findTests', () => {
  test('names a test by the blocks around it, at the line of its title', ({ expect }) => {
    const text = [
      "import { describe, test } from 'vitest';",
      "describe('Outer', () => {",
      "  describe('Inner', { timeout: 10 }, function () {",
      "    test('first', () => {});",
      '    it(',
      '      `second`,',
      '      () => {},',
      '    );',
      '  });',
      "  test('third' + ' part', () => {});",
      '});',
      "test('alone', () => {});",
    ].join('\n');
    expect(findTests('a.test.ts', text)).toEqual([
      { line: 3, titles: ['Outer', 'Inner', 'first'] },
      { line: 5, titles: ['Outer', 'Inner', 'second'] },
      { line: 9, titles: ['Outer', 'third part'] },
      { line: 11, titles: ['alone'] },
    ]);
  });

  test('reads through modifiers and conditions, of Vitest, Effect and Playwright', ({ expect }) => {
    expect(
      titlesOf(`
        describe.skipIf(process.env.CI)('A', () => {
          test.skip('b', () => {});
          it.effect('c', () => program);
          it.effect.skip('d', () => program);
          test.runIf(true)('e', () => {});
          test.todo('f');
        });
        test.describe('G', () => {
          test.describe.configure({ mode: 'serial' });
          test.beforeEach('a hook', async () => {});
          test.describe.serial('H', () => {
            test('i', { tag: '@QA-1' }, async ({ page }) => { await test.step('a step', async () => {}); });
          });
        });
      `),
    ).toEqual(['A › b', 'A › c', 'A › d', 'A › e', 'A › f', 'G › H › i']);
  });

  test('says nothing of a test whose name is only known when it runs', ({ expect }) => {
    expect(
      titlesOf(`
        test.each([1, 2])('adds %d', () => {});
        test.for([1, 2])('adds %d', () => {});
        describe.each(['a'])('in %s', () => { test('b', () => {}); });
        test(\`with \${name}\`, () => {});
        test(title, () => {});
        describe(Component.name, () => { test('c', () => {}); });
        const suite = () => { test('d', () => {}); };
        [1, 2].forEach(() => { test('e', () => {}); });
        /x/.test('not a test');
        for (const _ of [1]) { test('in a loop', () => {}); }
      `),
    ).toEqual(['in a loop']);
  });

  test('names a story as Storybook does, under its file', ({ expect }) => {
    const text = `
      const meta = { title: 'ui/Button' } satisfies Meta;
      export default meta;
      export type Props = {};
      export const Default: Story = {};
      export const WithIcon = { args: {} } satisfies Story;
      export const Named: Story = { name: 'By its own name' };
      export const Computed: Story = { name: title };
      export const Old = () => null;
      Old.storyName = 'Old one';
    `;
    expect(titlesOf(text, '/repo/src/Button.stories.tsx')).toEqual([
      'Button › Default',
      'Button › With Icon',
      'Button › By its own name',
      'Button › Old one',
    ]);
  });

  test('a file that does not parse has no answer', ({ expect }) => {
    expect(findTests('a.test.ts', "describe('A', () => {")).toBeUndefined();
  });
});
