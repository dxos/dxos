//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { findObjectLinks, objectLinkText, replaceObjectLinks } from './object-link-text.ts';

describe('object link text', () => {
  test.each(['Roadmap', 'Q4 [draft]', 'C:\\temp', 'ends with \\'])('round-trips %s', (label) => {
    const link = objectLinkText(label, 'echo:///01J00000000000000000000000');
    expect(replaceObjectLinks(`see ${link} today`)).toBe(`see ${label} today`);
  });

  test('an unmatched bracket before a link is not part of it', () => {
    expect(replaceObjectLinks('[@Bob: [Roadmap](echo:///id)', () => ' ')).toBe('[@Bob:  ');
  });

  test('an address holding a bracket is not a link', () => {
    const text = '[Roadmap](echo:///id[@Bob)';
    expect(replaceObjectLinks(text, () => ' ')).toBe(text);
  });

  test.each(['[', '[a](echo:', '\\['])('takes linear time for repeated %j', (unit) => {
    const start = performance.now();
    replaceObjectLinks(unit.repeat(50_000));
    expect(performance.now() - start).toBeLessThan(500);
  });

  test('finds the address of each object linked, once', () => {
    const [plan, notes] = ['echo:///plan', 'eid:notes'];
    const text = `${objectLinkText('Plan', plan)} ${objectLinkText('Notes', notes)} ${objectLinkText('Plan', plan)}`;
    expect(findObjectLinks(`${text} [site](https://example.com)`)).toEqual([plan, notes]);
  });

  test('leaves other links alone', () => {
    const text = '[site](https://example.com)';
    expect(replaceObjectLinks(text)).toBe(text);
  });
});
