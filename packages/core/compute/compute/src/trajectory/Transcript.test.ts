//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type ContentBlock } from '@dxos/types';

import * as Transcript from './Transcript.ts';

describe('Transcript titles', () => {
  test('a link reads as its label, on one line', ({ expect }) => {
    expect(Transcript.titleOf([text('[image.png](echo://SPACE/OBJECT)\n\nwhy is  this empty?')])).toBe(
      'image.png why is this empty?',
    );
  });

  test('a recorded title that was cut inside a link still reads as the label', ({ expect }) => {
    expect(Transcript.toTitle('[image.png](echo://BRJFEYCECW7N6E7DL6GYV7ISNQ4MPSONV/01MAMMZ7J…')).toBe('image.png');
  });

  test('an address with parentheses is left out whole, cut or not', ({ expect }) => {
    expect(Transcript.toTitle('Read [entry](https://example.com/a_(b)) first')).toBe('Read entry first');
    expect(Transcript.toTitle('Read [entry](https://example.com/a_(b')).toBe('Read entry');
  });

  test('a link with a title reads as its label, also when recorded cut inside the title', ({ expect }) => {
    expect(Transcript.toTitle('Read [entry](https://example.com "Its (long) title") first')).toBe('Read entry first');
    expect(Transcript.toTitle("Read [entry](https://example.com 'Title') first")).toBe('Read entry first');
    expect(Transcript.toTitle('Read [entry](https://example.com "Its ti…')).toBe('Read entry');
    expect(Transcript.toTitle('Read [entry](https://example.com …')).toBe('Read entry');
  });

  test('a quote that is never closed takes nothing after it away', ({ expect }) => {
    const text = 'Fix [entry](https://example.com "Title) in the docs';
    expect(Transcript.toTitle(text)).toBe(text);
  });

  test('a label may hold a pair of brackets', ({ expect }) => {
    expect(Transcript.toTitle('Read [arr[0]](https://example.com) first')).toBe('Read arr[0] first');
    expect(Transcript.toTitle('Read [arr[0] and [b](https://example.com) first')).toBe('Read [arr[0] and b first');
  });

  test('brackets that open no link stay, however many there are', ({ expect }) => {
    expect(Transcript.toTitle('['.repeat(32_000))).toBe(`${'['.repeat(79)}…`);
    expect(Transcript.toTitle(`${'[ '.repeat(20)}[entry](https://example.com)`)).toBe(`${'[ '.repeat(20)}entry`);
  });

  test('a long title is cut after its links are shortened', ({ expect }) => {
    const title = Transcript.toTitle(`[image.png](echo://${'A'.repeat(90)}) ${'word '.repeat(30)}`);
    expect(title).toHaveLength(80);
    expect(title).toMatch(/^image\.png word .*…$/);
  });

  test('what the system wrote is no title', ({ expect }) => {
    expect(Transcript.titleOf([text('Mode: supervisor.', 'synthetic')])).toBeUndefined();
    expect(Transcript.requestTitle([[text('Mode: supervisor.', 'synthetic')], [text('Fix the button.')]])).toBe(
      'Fix the button.',
    );
  });
});

const text = (text: string, disposition?: 'synthetic'): ContentBlock.Any => ({
  _tag: 'text',
  text,
  ...(disposition ? { disposition } : {}),
});
