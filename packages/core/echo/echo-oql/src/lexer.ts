//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';

import { type Span } from './ast.ts';
import { ParseError } from './errors.ts';

export type TokenKind = 'keyword' | 'ident' | 'string' | 'number' | 'punct' | 'eof';

export type Token = {
  readonly kind: TokenKind;
  /** Upper case for a keyword, the unquoted content for a string, the source text otherwise. */
  readonly text: string;
  readonly span: Span;
};

/**
 * Reserved words; an alias or a property cannot be one of these.
 */
export const KEYWORDS = [
  'SELECT',
  'DISTINCT',
  'FROM',
  'WHERE',
  'GROUP',
  'ORDER',
  'BY',
  'LIMIT',
  'OFFSET',
  'UNION',
  'EXCEPT',
  'AS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'SET',
  'ASC',
  'DESC',
  'TRUE',
  'FALSE',
  'NULL',
  'ANY',
  'CHILDREN',
  'PARENT',
  'COUNT',
  'MIN',
  'MAX',
  'SUM',
  'IS_DEFINED',
  'IS_UNDEFINED',
  'HAS_TAG',
  'MATCHES',
] as const;

const KEYWORD_SET: ReadonlySet<string> = new Set(KEYWORDS);

// Longest first, so `]->` is not read as `]-` and `<-[` not as `<`.
const PUNCTUATION = [
  '<-[',
  ']->',
  '-[',
  ']-',
  '<>',
  '!=',
  '<=',
  '>=',
  '=',
  '<',
  '>',
  '(',
  ')',
  ',',
  '.',
  '*',
  '/',
  '$',
  ':',
  ';',
];

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;
const DIGIT = /[0-9]/;

/**
 * Splits OQL text into tokens, ending with one `eof` token.
 */
export const tokenize = (text: string): Result.Result<Token[], ParseError> => {
  const tokens: Token[] = [];
  let offset = 0;
  let line = 1;
  let column = 1;

  const spanFrom = (start: { offset: number; line: number; column: number }): Span => ({
    offset: start.offset,
    length: offset - start.offset,
    line: start.line,
    column: start.column,
  });

  const advance = (count: number) => {
    for (let index = 0; index < count; index++) {
      if (text[offset] === '\n') {
        line++;
        column = 1;
      } else {
        column++;
      }
      offset++;
    }
  };

  while (offset < text.length) {
    const char = text[offset];
    if (/\s/.test(char)) {
      advance(1);
      continue;
    }

    if (text.startsWith('--', offset)) {
      while (offset < text.length && text[offset] !== '\n') {
        advance(1);
      }
      continue;
    }

    const start = { offset, line, column };
    if (text.startsWith('/*', offset)) {
      const end = text.indexOf('*/', offset + 2);
      if (end === -1) {
        advance(2);
        return Result.fail(
          new ParseError({
            message: 'unterminated comment',
            expected: ['*/'],
            found: 'end of input',
            span: spanFrom(start),
          }),
        );
      }
      advance(end + 2 - offset);
      continue;
    }

    if (char === "'") {
      advance(1);
      let value = '';
      let closed = false;
      while (offset < text.length) {
        if (text[offset] === "'") {
          if (text[offset + 1] === "'") {
            value += "'";
            advance(2);
            continue;
          }
          advance(1);
          closed = true;
          break;
        }
        value += text[offset];
        advance(1);
      }
      if (!closed) {
        return Result.fail(
          new ParseError({
            message: 'unterminated string',
            expected: ["'"],
            found: 'end of input',
            span: spanFrom(start),
          }),
        );
      }
      tokens.push({ kind: 'string', text: value, span: spanFrom(start) });
      continue;
    }

    if (char === '"') {
      advance(1);
      return Result.fail(
        new ParseError({
          message: 'strings are single-quoted',
          expected: ["'"],
          found: '"',
          span: spanFrom(start),
        }),
      );
    }

    if (DIGIT.test(char) || (char === '-' && DIGIT.test(text[offset + 1] ?? ''))) {
      advance(1);
      while (offset < text.length && DIGIT.test(text[offset])) {
        advance(1);
      }
      if (text[offset] === '.' && DIGIT.test(text[offset + 1] ?? '')) {
        advance(1);
        while (offset < text.length && DIGIT.test(text[offset])) {
          advance(1);
        }
      }
      tokens.push({ kind: 'number', text: text.slice(start.offset, offset), span: spanFrom(start) });
      continue;
    }

    if (IDENT_START.test(char)) {
      while (offset < text.length && IDENT_PART.test(text[offset])) {
        advance(1);
      }
      const word = text.slice(start.offset, offset);
      const upper = word.toUpperCase();
      tokens.push(
        KEYWORD_SET.has(upper)
          ? { kind: 'keyword', text: upper, span: spanFrom(start) }
          : { kind: 'ident', text: word, span: spanFrom(start) },
      );
      continue;
    }

    const punct = PUNCTUATION.find((candidate) => text.startsWith(candidate, offset));
    if (punct) {
      advance(punct.length);
      tokens.push({ kind: 'punct', text: punct, span: spanFrom(start) });
      continue;
    }

    advance(1);
    return Result.fail(
      new ParseError({
        message: `unexpected character ${char}`,
        expected: [],
        found: char,
        span: spanFrom(start),
      }),
    );
  }

  tokens.push({ kind: 'eof', text: '', span: { offset, length: 0, line, column } });
  return Result.succeed(tokens);
};
