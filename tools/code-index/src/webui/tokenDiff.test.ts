//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { semanticDiff } from './tokenDiff.ts';

/** Each line as its marker and text, a changed token wrapped in brackets. */
const render = (before: string, after: string) =>
  semanticDiff(before, after).map(({ op, text, marks }) => {
    let marked = text;
    for (const [from, to] of marks.toReversed()) {
      marked = `${marked.slice(0, from)}[${marked.slice(from, to)}]${marked.slice(to)}`;
    }
    return `${op} ${marked}`;
  });

describe('semanticDiff', () => {
  test('a changed line marks the tokens that changed, not the whole line', ({ expect }) => {
    expect(render('const add = (a, b) => a + b;', 'const add = (a, b) => b + a;')).toEqual([
      // Swapped operands align on one of them: `b` is kept, and `a +` moves round it.
      '- const add = (a, b) => [a +] b;',
      '+ const add = (a, b) => b [+ a];',
    ]);
    expect(render('f(a, b);', 'f(a, b, c = 0);')).toEqual(['- f(a, b);', '+ f(a, b[, c = 0]);']);
  });

  test('changed tokens with only whitespace between them are one mark; a kept token splits them', ({ expect }) => {
    expect(render('call(one, two);', 'call(uno,   dos);')).toEqual([
      '- call([one], [two]);',
      '+ call([uno],   [dos]);',
    ]);
    expect(render('x = a;', 'x = new   Thing(a);')).toEqual(['- x = a;', '+ x = [new   Thing(]a[)];']);
  });

  test('a run that only re-lays its tokens is no change, and shows as the head has it', ({ expect }) => {
    const before = ['export const fmt = (a: number): string => String(a);', 'export const x = 1;'].join('\n');
    const after = ['export const fmt = (a: number): string =>', '  String(a);', '', 'export const x = 1;'].join('\n');
    expect(render(before, after)).toEqual([
      '  export const fmt = (a: number): string =>',
      '    String(a);',
      '  ',
      '  export const x = 1;',
    ]);
  });

  test('a line wholly added or removed is marked by its line alone; the kept lines around it are kept', ({
    expect,
  }) => {
    expect(render('a();\nb();', 'a();\nc(1, 2);\nb();')).toEqual(['  a();', '+ c(1, 2);', '  b();']);
    expect(render('', 'export const added = 1;')).toEqual(['+ export const added = 1;']);
  });

  test('a string or comment is one token, changed as a whole', ({ expect }) => {
    expect(render("log('hello world'); // greet", "log('hello there'); // greet")).toEqual([
      "- log(['hello world']); // greet",
      "+ log(['hello there']); // greet",
    ]);
  });
});
