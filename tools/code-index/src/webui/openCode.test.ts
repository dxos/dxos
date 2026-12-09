//
// Copyright 2026 DXOS.org
//
// @vitest-environment jsdom

import { describe, test } from 'vitest';

import { linkTarget, onOpenRequest, requestOpen } from './openCode.ts';

describe('openCode', () => {
  test("a click inside a reply's code link names its tree id; a click elsewhere names none", ({ expect }) => {
    document.body.innerHTML =
      '<p>See <span><dx-anchor eid="sym:https://dxos.org/deus/file/a.ts#Box"><b id="in">Box</b></dx-anchor></span>' +
      ' and <span id="out">this</span>.</p>';
    expect(linkTarget(document.getElementById('in'))).toBe('sym:https://dxos.org/deus/file/a.ts#Box');
    expect(linkTarget(document.getElementById('out'))).toBeUndefined();
    expect(linkTarget(null)).toBeUndefined();
  });

  test('a request reaches every listener until it unsubscribes', ({ expect }) => {
    const seen: string[] = [];
    const stop = onOpenRequest((id) => seen.push(id));
    requestOpen('mod:a');
    stop();
    requestOpen('mod:b');
    expect(seen).toEqual(['mod:a']);
  });
});
