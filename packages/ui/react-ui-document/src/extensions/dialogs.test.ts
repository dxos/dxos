//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { Leaf, Slice } from 'wordgard/doc';
import { GardState } from 'wordgard/state';

import { createBasicExtensions } from './basic.ts';
import { type LinkRequest, isSafeLinkUrl, mapDialogRequest } from './dialogs.ts';

describe('isSafeLinkUrl', () => {
  test('web, mail and relative links are allowed', ({ expect }) => {
    expect(isSafeLinkUrl('https://dxos.org')).toBe(true);
    expect(isSafeLinkUrl('http://dxos.org/a?b=c')).toBe(true);
    expect(isSafeLinkUrl('mailto:hello@dxos.org')).toBe(true);
    expect(isSafeLinkUrl('/docs')).toBe(true);
  });

  test('links that run script are refused', ({ expect }) => {
    expect(isSafeLinkUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeLinkUrl(' JavaScript:alert(1)')).toBe(false);
    expect(isSafeLinkUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeLinkUrl('vbscript:msgbox(1)')).toBe(false);
  });
});

describe('mapDialogRequest', () => {
  const state = GardState.create({ doc: '<p>Hello world</p>', config: createBasicExtensions() });
  const request: LinkRequest = {
    kind: 'link',
    from: 7,
    to: 12,
    label: 'world',
    url: '',
    anchor: new DOMRect(),
  };
  const textAt = (doc: GardState['doc'], { from, to }: LinkRequest) => Slice.get(doc, from, to).textContent();

  test('text inserted before the range moves it', ({ expect }) => {
    const { state: next, changes } = state.update({ changes: { from: 1, insert: [Leaf.text('Big ')] } });
    const mapped = mapDialogRequest(request, changes);
    expect(textAt(next.doc, mapped)).toBe('world');
  });

  test('text inserted at its ends stays outside the range', ({ expect }) => {
    const { state: next, changes } = state.update({
      changes: [
        { from: 7, insert: [Leaf.text('<')] },
        { from: 12, insert: [Leaf.text('>')] },
      ],
    });
    expect(textAt(next.doc, mapDialogRequest(request, changes))).toBe('world');
  });

  test('a deleted range collapses', ({ expect }) => {
    const { changes } = state.update({ changes: { from: 6, to: 12 } });
    const mapped = mapDialogRequest(request, changes);
    expect(mapped.to).toBe(mapped.from);
  });

  test('an unrelated change leaves the request as it is', ({ expect }) => {
    const { changes } = state.update({ changes: { from: 12, to: 12 } });
    expect(mapDialogRequest(request, changes)).toBe(request);
  });
});
