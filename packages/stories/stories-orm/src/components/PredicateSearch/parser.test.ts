//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type PredicateDefinition, completionAt, parseSearch, quoteValue } from './parser.ts';

describe('parseSearch', () => {
  test('reads words and predicates', ({ expect }) => {
    const { text, predicates, errors } = parse('foo organization:google author:bob');
    expect(text).toEqual(['foo']);
    expect(predicates).toEqual([
      { name: 'organization', value: 'google', negated: false, from: 4, to: 23 },
      { name: 'author', value: 'bob', negated: false, from: 24, to: 34 },
    ]);
    expect(errors).toEqual([]);
  });

  test('keeps the spaces of a quoted value and of a quoted word', ({ expect }) => {
    const { text, predicates, errors } = parse('"deep learning" author:"Ada Lovelace" net');
    expect(text).toEqual(['deep learning', 'net']);
    expect(predicates).toMatchObject([{ name: 'author', value: 'Ada Lovelace' }]);
    expect(errors).toEqual([]);
  });

  test('reads a quote left open to the end', ({ expect }) => {
    const { text, predicates } = parse('one author:"Ada Lov');
    expect(text).toEqual(['one']);
    expect(predicates).toMatchObject([{ name: 'author', value: 'Ada Lov' }]);
  });

  test('reads a negation, and reports one that cannot be answered', ({ expect }) => {
    expect(parse('-author:bob').predicates).toMatchObject([{ name: 'author', value: 'bob', negated: true }]);
    const { predicates, errors } = parse('x -title:bob');
    expect(predicates).toEqual([]);
    expect(errors).toEqual([{ from: 2, to: 12, message: 'title: cannot be excluded' }]);
  });

  test('reports a predicate with no value', ({ expect }) => {
    for (const text of ['foo author:', 'foo author:""']) {
      const parsed = parse(text);
      expect(parsed.text).toEqual(['foo']);
      expect(parsed.predicates).toEqual([]);
      expect(parsed.errors).toEqual([{ from: 4, to: text.length, message: 'author: needs a value' }]);
    }
  });

  test('reports an unknown name at the name, and keeps it out of the predicates', ({ expect }) => {
    const { text, predicates, errors } = parse('foo venue:nature has:star');
    expect(text).toEqual(['foo']);
    expect(predicates).toMatchObject([{ name: 'has', value: 'star' }]);
    expect(errors).toEqual([{ from: 4, to: 9, message: 'Unknown predicate: venue' }]);
  });

  test('reports a value that is not one of the fixed ones, or that the definition refuses', ({ expect }) => {
    expect(parse('has:pdf').errors).toEqual([{ from: 4, to: 7, message: 'has: takes star' }]);
    expect(parse('year:soon').errors).toEqual([{ from: 5, to: 9, message: 'year: needs a number' }]);
    expect(parse('year:2020').errors).toEqual([]);
  });

  test('names a predicate by its definition where an alias or another case is written', ({ expect }) => {
    expect(parse('org:google Author:bob').predicates).toMatchObject([
      { name: 'organization', value: 'google' },
      { name: 'author', value: 'bob' },
    ]);
  });

  test('keeps every one of a repeated predicate', ({ expect }) => {
    expect(parse('author:ada author:bob author:ada').predicates.map(({ value }) => value)).toEqual([
      'ada',
      'bob',
      'ada',
    ]);
  });

  test('ignores extra whitespace', ({ expect }) => {
    const { text, predicates, errors, tokens } = parse('  foo \t author:bob\n  ""  ');
    expect(text).toEqual(['foo']);
    expect(predicates).toMatchObject([{ name: 'author', value: 'bob', from: 8, to: 18 }]);
    expect(errors).toEqual([]);
    expect(tokens).toHaveLength(2);
    expect(parse('   ')).toEqual({ text: [], predicates: [], errors: [], tokens: [] });
  });

  test('takes a word that only looks like a predicate as text', ({ expect }) => {
    const { text, predicates, errors } = parse('10:30 :bar "author:bob"');
    // A quote before the name makes the word text, colon and all.
    expect(text).toEqual(['10:30', ':bar', 'author:bob']);
    expect(predicates).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('refuses to exclude a word, unless the minus is quoted or stands alone', ({ expect }) => {
    for (const word of ['-foo', '-"deep learning"', '-10:30']) {
      const { text, predicates, errors, tokens } = parse(`bar ${word}`);
      expect(text).toEqual(['bar']);
      expect(predicates).toEqual([]);
      expect(errors).toEqual([{ from: 4, to: 4 + word.length, message: `${word}: a word cannot be excluded` }]);
      expect(tokens).toHaveLength(2);
    }
    expect(parse('"-foo" - semi-final')).toMatchObject({ text: ['-foo', '-', 'semi-final'], errors: [] });
  });
});

describe('completionAt', () => {
  test('completes a name at the start of a word', ({ expect }) => {
    expect(complete('foo |')).toEqual({ kind: 'name', from: 4, to: 4, prefix: '' });
    expect(complete('foo au|')).toEqual({ kind: 'name', from: 4, to: 6, prefix: 'au' });
    expect(complete('-au|')).toEqual({ kind: 'name', from: 1, to: 3, prefix: 'au' });
    expect(complete('au|thor:bob')).toEqual({ kind: 'name', from: 0, to: 7, prefix: 'au' });
  });

  test('completes a value after the colon', ({ expect }) => {
    expect(complete('foo has:|')).toMatchObject({ kind: 'value', from: 8, to: 8, prefix: '' });
    expect(complete('author:"Ada L|')).toMatchObject({ kind: 'value', from: 7, to: 13, prefix: 'Ada L' });
    expect(complete('org:go|ogle x')).toMatchObject({
      kind: 'value',
      from: 4,
      to: 10,
      prefix: 'go',
      definition: { name: 'organization' },
    });
  });

  test('completes nothing after an unknown name, nor in a word that is no name', ({ expect }) => {
    expect(complete('venue:na|')).toBeUndefined();
    expect(complete('10:3|')).toBeUndefined();
    expect(complete('"deep le|')).toBeUndefined();
  });
});

describe('quoteValue', () => {
  test('quotes a value with a space alone', ({ expect }) => {
    expect(quoteValue('bob')).toBe('bob');
    expect(quoteValue('Ada Lovelace')).toBe('"Ada Lovelace"');
  });
});

const DEFINITIONS: PredicateDefinition[] = [
  { name: 'title', negatable: false },
  { name: 'author' },
  { name: 'organization', aliases: ['org'] },
  { name: 'year', validate: (value) => (/^\d+$/.test(value) ? undefined : 'year: needs a number') },
  { name: 'has', values: ['star'] },
];

const parse = (text: string) => parseSearch(text, DEFINITIONS);

/** The completion at the `|` of `marked`. */
const complete = (marked: string) => completionAt(marked.replace('|', ''), marked.indexOf('|'), DEFINITIONS);
