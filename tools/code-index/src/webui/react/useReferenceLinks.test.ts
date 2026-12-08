//
// Copyright 2026 DXOS.org
//
// @vitest-environment jsdom

import { describe, test } from 'vitest';

import { NO_REFERENCES, isReferenceText } from './useReferenceLinks.ts';

describe('isReferenceText', () => {
  test("code is a reference; a line number, a comment and a card's relation lists are not", ({ expect }) => {
    document.body.innerHTML = [
      '<div id="card">',
      '<code><span id="name">Box</span><span class="token comment" id="comment">// Box</span></code>',
      '<span class="linenumber" id="number">12</span>',
      `<div ${NO_REFERENCES}><button><span id="relation">Box</span></button></div>`,
      '</div>',
    ].join('');
    const at = (id: string) => document.getElementById(id) ?? document.body;
    expect(isReferenceText(at('name'))).toBe(true);
    expect(isReferenceText(at('comment'))).toBe(false);
    expect(isReferenceText(at('number'))).toBe(false);
    expect(isReferenceText(at('relation'))).toBe(false);
  });
});
