// @vitest-environment node

//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { Leaf, Mark } from 'wordgard/doc';
import { Color, Paragraph } from 'wordgard/types';

import { documentSchema } from '../schema.ts';
import { accessorOf, createHandle } from '../testing.ts';
import { readDoc, updateDoc } from '../update.ts';
import { mergeMarkdown } from './merge.ts';
import { fromMarkdown } from './parse.ts';
import { toMarkdown } from './serialize.ts';

/** A document whose second paragraph is red, which markdown cannot hold. */
const coloured = () =>
  documentSchema().doc([
    Paragraph.create([Leaf.text('First')]),
    Paragraph.create([Leaf.text('Red', Color.of('red').addToSet(Mark.none))]),
  ]);

describe('mergeMarkdown', () => {
  test('an untouched block keeps formatting markdown cannot hold', ({ expect }) => {
    const original = coloured();
    const merged = mergeMarkdown(original, 'First, edited\n\nRed\n');
    expect(toMarkdown(merged).markdown).toBe('First, edited\n\nRed\n');
    expect(merged.content[1]).toBe(original.content[1]);
  });

  test('an edited block is parsed again', ({ expect }) => {
    const merged = mergeMarkdown(coloured(), 'First\n\nRed and **bold**\n');
    expect(toMarkdown(merged).markdown).toBe('First\n\nRed and **bold**\n');
  });

  test('blocks can be inserted and removed', ({ expect }) => {
    const original = fromMarkdown('one\n\ntwo\n\nthree\n');
    const merged = mergeMarkdown(original, 'zero\n\none\n\nthree\n');
    expect(toMarkdown(merged).markdown).toBe('zero\n\none\n\nthree\n');
    expect(merged.content[1]).toBe(original.content[0]);
    expect(merged.content[2]).toBe(original.content[2]);
  });
});

describe('merge into stored text', () => {
  test("a peer's edit to another block survives an edit read from the merged text", ({ expect }) => {
    const handle = createHandle();
    const accessor = accessorOf(handle);
    updateDoc(accessor, fromMarkdown('one\n\ntwo\n'));

    // A peer edits the first paragraph; the edit is merged before the agent's next read.
    const peer = handle.fork();
    updateDoc(accessorOf(peer), fromMarkdown('one, by a peer\n\ntwo\n'));
    handle.merge(peer);

    const read = readDoc(accessor);
    const view = toMarkdown(read).markdown;
    updateDoc(accessor, mergeMarkdown(read, view.replace('two', 'two, by the agent')));
    expect(toMarkdown(readDoc(accessor)).markdown).toBe('one, by a peer\n\ntwo, by the agent\n');
  });
});
