//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { findQuote } from './quote.ts';

const found = (markdown: string, quote: string) => {
  const range = findQuote(markdown, quote);
  return range && markdown.slice(range.from, range.to);
};

describe('findQuote', () => {
  test('finds a quote through formatting, line breaks and links', ({ expect }) => {
    expect(found('So **Priya** owns\nthe [mailer](echo:/a/b).', 'priya owns the mailer')).toBe(
      'Priya** owns\nthe [mailer',
    );
    expect(found('[Priya](echo:/a/b) owns it.', 'Priya owns it.')).toBe('Priya](echo:/a/b) owns it');
  });

  test('finds nothing for a quote that is not there or has no words', ({ expect }) => {
    expect(findQuote('Priya owns it.', 'Omar owns it')).toBeUndefined();
    expect(findQuote('Priya owns it.', '...')).toBeUndefined();
  });
});
