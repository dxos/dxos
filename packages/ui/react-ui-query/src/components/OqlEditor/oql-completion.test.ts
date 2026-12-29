//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { completeKeyword } from './oql-completion.ts';

const at = (text: string) => completeKeyword(text, text.length);

describe('completeKeyword', () => {
  test('offers the keywords that fit the position, most likely first', ({ expect }) => {
    expect(at('SEL')).toEqual({ from: 0, keywords: ['SELECT'] });
    expect(at('SELECT p F')).toEqual({ from: 9, keywords: ['FROM'] });
    expect(at('SELECT p FROM /Person p W')?.keywords).toEqual(['WHERE']);
    expect(at('SELECT p FROM /Person p WHERE p.age > 3 O')?.keywords).toEqual(['OR', 'ORDER', 'OFFSET']);
    expect(at('SELECT p FROM /Person p ORDER ')?.keywords).toEqual(['BY']);
    expect(at("SELECT p FROM /Person p WHERE p.name = 'x' ")?.keywords).toEqual([
      'AND',
      'OR',
      'ORDER',
      'GROUP',
      'LIMIT',
      'OFFSET',
      'UNION',
      'EXCEPT',
    ]);
  });

  test('keeps the letter case of the typed word', ({ expect }) => {
    expect(at('select p fr')?.keywords).toEqual(['from']);
  });

  test('offers nothing where a keyword cannot stand', ({ expect }) => {
    expect(at('SELECT p FROM /Person p WHERE p.a')).toBeUndefined();
    expect(at('SELECT p FROM /Pe')).toBeUndefined();
    expect(at("SELECT p FROM /Person p WHERE p.name = 'an")).toBeUndefined();
    expect(at('SELECT p -- fr')).toBeUndefined();
    expect(at('SELECT p FROM')).toBeUndefined();
    expect(completeKeyword('SELECT p FROM', 2)).toBeUndefined();
    expect(at('SELECT p FROM /Person pwho.name = 1 ')).toBeUndefined();
  });
});
