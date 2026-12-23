//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { factCheck, factComment, sentenceAt } from './document-actions.ts';
import { SAMPLE_FACTS } from './semantic-facts.ts';

describe('sentenceAt', () => {
  const paragraph = 'First one. Second one! Third';

  test('keeps closing quotes and brackets with their sentence', ({ expect }) => {
    const text = 'She said "Go." Then (he left.) Done';
    expect(sentenceAt(text, 2).text).toBe('She said "Go."');
    expect(sentenceAt(text, 17).text).toBe('Then (he left.)');
  });

  test('finds the sentence around an offset', ({ expect }) => {
    expect(sentenceAt(paragraph, 0)).toEqual({ from: 0, to: 10, text: 'First one.' });
    expect(sentenceAt(paragraph, 14)).toEqual({ from: 11, to: 22, text: 'Second one!' });
    expect(sentenceAt(paragraph, 26)).toEqual({ from: 23, to: 28, text: 'Third' });
  });

  test('the space after a sentence belongs to the next one', ({ expect }) => {
    expect(sentenceAt(paragraph, 10).text).toBe('Second one!');
  });
});

describe('factCheck', () => {
  test('replaces an object a more certain fact contradicts', ({ expect }) => {
    const result = factCheck('Alice is flying to Paris next week.', SAMPLE_FACTS);
    expect(result?.text).toBe('Alice is flying to Rome next week.');
    expect(result?.facts.map(({ id }) => id)).toEqual(['f2', 'f1']);
  });

  test('leaves a sentence the facts agree with', ({ expect }) => {
    expect(factCheck('Alice is flying to Rome next week.', SAMPLE_FACTS)).toBeUndefined();
  });

  test('leaves a sentence about nobody the facts know', ({ expect }) => {
    expect(factCheck('Bob is flying to Paris next week.', SAMPLE_FACTS)).toBeUndefined();
  });
});

describe('factComment', () => {
  test('cites the source fact and the fact it outweighs', ({ expect }) => {
    const result = factCheck('Alice is flying to Paris next week.', SAMPLE_FACTS);
    expect(result && factComment(result).split('\n')).toEqual([
      'The facts suggest: “Alice is flying to Rome next week.”',
      '',
      "Source: “Alice told me she's definitely going to Rome, not Paris.” (bob, dxn:gmail:msg-2, 2026-06-07; CT+ 0.95)",
      "Outweighs: “I think I'm probably going to Paris next week” (alice, dxn:gmail:msg-1, 2026-06-06; PR+ 0.6)",
    ]);
  });
});
