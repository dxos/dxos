//
// Copyright 2026 DXOS.org
//
// @vitest-environment jsdom

import { describe, test } from 'vitest';

import { anchorAt, describeAnchor, gutterAnchorAt } from './commentAnchor.ts';

const html = (markup: string) => {
  document.body.innerHTML = markup;
  return (selector: string) => document.querySelector(selector) ?? document.body;
};

describe('anchorAt', () => {
  test('a tree row is commented on as its node', ({ expect }) => {
    const at = html(
      '<div data-tree-row data-object-id="sym:x#Box"><span class="dx-tree-item-text">Box</span><span id="in">class</span></div>',
    );
    expect(anchorAt(at('#in'))).toEqual({ id: 'sym:x#Box', label: 'Box' });
    expect(anchorAt(at('body'))).toBeUndefined();
  });

  test("a click in a card's code is on the file's line, by the newlines before it, gutter numbers aside", ({
    expect,
  }) => {
    const at = html(
      [
        '<div data-card-id="sym:x#Box"><span data-testid="tree-card-title">Box</span>',
        '<div data-code-path="src/Box.ts" data-code-line="10">',
        '<pre data-testid="tree-card-code"><code>',
        '<span class="linenumber">10</span><span>class Box {\n</span>',
        '<span class="linenumber">11</span><span>  size = 1;\n</span>',
        '<span class="linenumber">12</span><span id="third">}</span>',
        '</code></pre></div></div>',
      ].join(''),
    );
    const third = at('#third');
    expect(anchorAt(third, { node: third.firstChild ?? third, offset: 0 })).toEqual({
      id: 'sym:x#Box',
      label: 'Box',
      path: 'src/Box.ts',
      line: 12,
    });
    expect(describeAnchor({ id: 'sym:x#Box', label: 'Box', path: 'src/Box.ts', line: 12 })).toBe(
      '`Box` (src/Box.ts:12)',
    );
  });

  test('a line element counts as one line, and a signature has no file line', ({ expect }) => {
    const at = html(
      [
        '<div data-card-id="spec:x"><span data-testid="tree-card-title">PLUGIN.mdl</span>',
        '<div data-code-path="PLUGIN.mdl" data-code-line="5">',
        '<div data-testid="tree-card-code"><div data-reference-line>a</div><div data-reference-line id="b">b</div></div>',
        '<div data-testid="tree-card-signature"><span id="sig">sig</span></div>',
        '</div></div>',
      ].join(''),
    );
    const line = at('#b');
    expect(anchorAt(line, { node: line.firstChild ?? line, offset: 0 })?.line).toBe(6);
    const signature = at('#sig');
    expect(anchorAt(signature, { node: signature.firstChild ?? signature, offset: 0 })).toEqual({
      id: 'spec:x',
      label: 'PLUGIN.mdl',
      path: 'PLUGIN.mdl',
      line: undefined,
    });
  });
});

describe('gutterAnchorAt', () => {
  test("a gutter number is a comment on that line of the card's file; other clicks are not", ({ expect }) => {
    const at = html(
      [
        '<div data-card-id="sym:x#Box"><span data-testid="tree-card-title">Box</span>',
        '<div data-code-path="src/Box.ts" data-code-line="10">',
        '<pre data-testid="tree-card-code"><code>',
        '<span class="linenumber" id="eleven">11</span><span id="code">  size = 1;\n</span>',
        '</code></pre>',
        '<pre data-testid="tree-card-signature"><span class="linenumber" id="sig">1</span></pre>',
        '</div></div>',
      ].join(''),
    );
    expect(gutterAnchorAt(at('#eleven'))).toEqual({ id: 'sym:x#Box', label: 'Box', path: 'src/Box.ts', line: 11 });
    expect(gutterAnchorAt(at('#code'))).toBeUndefined();
    // A signature is not the file's lines, so its numbers start no comment.
    expect(gutterAnchorAt(at('#sig'))).toBeUndefined();
  });
});
