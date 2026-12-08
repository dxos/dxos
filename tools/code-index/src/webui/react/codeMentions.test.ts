//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { mentionLabels, mentionText } from './codeMentions.ts';

describe('mentionText', () => {
  test("a mention is written as the agent's own code links are, escaped, with a space after it", ({ expect }) => {
    expect(mentionText('sym:https://dxos.org/deus/file/a.ts#Box', 'Box<T>')).toBe(
      '<reference ref="sym:https://dxos.org/deus/file/a.ts#Box">Box&lt;T></reference> ',
    );
  });
});

describe('mentionLabels', () => {
  test('a sent prompt shows each mention by its name', ({ expect }) => {
    const text = `What calls ${mentionText('sym:x#add', 'Box<T>.add')}?`;
    expect(mentionLabels(text)).toBe('What calls Box<T>.add ?');
  });
});
