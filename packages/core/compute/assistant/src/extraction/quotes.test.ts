//
// Copyright 2025 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { insertReferences } from './quotes.ts';

describe('insertReferences', () => {
  test('should replace quotes with DXN references', () => {
    const quotes = {
      references: [{ quote: 'computational irreducibility', id: '01JTG9JW11XGWJZ32AW8ET93D1' }],
    };

    expect(insertReferences('This is a computational irreducibility test.', quotes)).toBe(
      'This is a [computational irreducibility](echo:///01JTG9JW11XGWJZ32AW8ET93D1) test.',
    );
    expect(
      insertReferences(
        "And what I'd like to talk today about is Steven Wolfram's concept of a computational irreducibility.",
        quotes,
      ),
    ).toBe(
      "And what I'd like to talk today about is Steven Wolfram's concept of a [computational irreducibility](echo:///01JTG9JW11XGWJZ32AW8ET93D1).",
    );
  });

  test('does not nest links when one quote is a substring of another', () => {
    const quotes = {
      references: [
        { quote: 'Sarah', id: '01JTG9JW11XGWJZ32AW8ET93D1' },
        { quote: 'Sarah Johnson', id: '01JTG9JW11XGWJZ32AW8ET93D1' },
      ],
    };

    // "Sarah Johnson" is linked as a whole (processed first); the standalone "Sarah" is linked
    // separately; the "Sarah" inside the first link is left untouched (no nested `[[..](..)](..)`).
    expect(insertReferences('Sarah Johnson spoke. Later Sarah left.', quotes)).toBe(
      '[Sarah Johnson](echo:///01JTG9JW11XGWJZ32AW8ET93D1) spoke. Later [Sarah](echo:///01JTG9JW11XGWJZ32AW8ET93D1) left.',
    );
  });

  test('does not re-link a repeated quote inside an already-inserted link', () => {
    const quotes = { references: [{ quote: 'Amco', id: '01JTG9JW11XGWJZ32AW8ET93D1' }] };

    expect(insertReferences('Amco and Amco again.', quotes)).toBe(
      '[Amco](echo:///01JTG9JW11XGWJZ32AW8ET93D1) and [Amco](echo:///01JTG9JW11XGWJZ32AW8ET93D1) again.',
    );
  });

  test('links a short quote only as a whole word', () => {
    const quotes = { references: [{ quote: 'Al', id: '01JTG9JW11XGWJZ32AW8ET93D1' }] };
    expect(insertReferences('I met Al in Dallas.', quotes)).toEqual(
      'I met [Al](echo:///01JTG9JW11XGWJZ32AW8ET93D1) in Dallas.',
    );
  });
});
