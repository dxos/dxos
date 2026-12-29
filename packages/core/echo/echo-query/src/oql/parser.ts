//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';

import {
  type AggregateFunction,
  type CompareOperator,
  type Expr,
  type FromItem,
  type OrderTerm,
  type Path,
  type Projection,
  type ProjectionItem,
  type Select,
  type SetOperator,
  type Span,
  type Statement,
  type Value,
} from './ast.ts';
import { ParseError } from './errors.ts';
import { type Token, tokenize } from './lexer.ts';

const COMPARE_OPERATORS: Record<string, CompareOperator> = {
  '=': 'eq',
  '<>': 'neq',
  '!=': 'neq',
  '<': 'lt',
  '<=': 'lte',
  '>': 'gt',
  '>=': 'gte',
};

const AGGREGATE_FUNCTIONS: Record<string, AggregateFunction> = {
  COUNT: 'count',
  MIN: 'min',
  MAX: 'max',
  SUM: 'sum',
};

/**
 * Parses OQL text into a {@link Statement}.
 */
export const parse = (text: string): Result.Result<Statement, ParseError> => {
  const tokens = tokenize(text);
  if (Result.isFailure(tokens)) {
    return Result.fail(tokens.failure);
  }

  try {
    return Result.succeed(new Parser(text, tokens.success).statement());
  } catch (error) {
    if (error instanceof ParseError) {
      return Result.fail(error);
    }
    throw error;
  }
};

/** Deeper nesting would overflow the call stack before the parser could report where. */
const MAX_DEPTH = 100;

class Parser {
  #position = 0;
  #depth = 0;

  constructor(
    private readonly _text: string,
    private readonly _tokens: readonly Token[],
  ) {}

  statement(): Statement {
    const start = this.#peek();
    if (start.kind === 'ident' && start.text.toUpperCase() === 'IMPORT') {
      this.#unsupported('IMPORT', start);
    }
    if (start.kind === 'punct' && start.text === '<') {
      this.#unsupported('a query hint such as <TRACE> or <HINT>', start);
    }

    const selects = [this.#select()];
    const operators: SetOperator[] = [];
    for (;;) {
      if (this.#acceptKeyword('UNION')) {
        operators.push('union');
      } else if (this.#acceptKeyword('EXCEPT')) {
        operators.push('except');
      } else {
        break;
      }
      selects.push(this.#select());
    }

    const end = this.#peek();
    if (end.kind !== 'eof') {
      this.#fail(['end of query'], end);
    }
    return { selects, operators, span: this.#spanFrom(start) };
  }

  #select(): Select {
    const start = this.#expectKeyword('SELECT');
    const distinct = this.#acceptKeyword('DISTINCT') !== undefined;
    const projection = this.#projection();
    this.#expectKeyword('FROM');
    const from = [this.#fromItem()];
    while (this.#acceptPunct(',')) {
      from.push(this.#fromItem());
    }

    let where: Expr | undefined;
    if (this.#acceptKeyword('WHERE')) {
      where = this.#expr();
    }

    let groupBy: Path[] | undefined;
    if (this.#acceptKeyword('GROUP')) {
      this.#expectKeyword('BY');
      groupBy = [this.#path()];
      while (this.#acceptPunct(',')) {
        groupBy.push(this.#path());
      }
    }

    let orderBy: OrderTerm[] | undefined;
    if (this.#acceptKeyword('ORDER')) {
      this.#expectKeyword('BY');
      orderBy = [this.#orderTerm()];
      while (this.#acceptPunct(',')) {
        orderBy.push(this.#orderTerm());
      }
    }

    let limit: number | undefined;
    if (this.#acceptKeyword('LIMIT')) {
      limit = this.#count();
    }

    let offset: number | undefined;
    if (this.#acceptKeyword('OFFSET')) {
      offset = this.#count();
    }

    return { distinct, projection, from, where, groupBy, orderBy, limit, offset, span: this.#spanFrom(start) };
  }

  #projection(): Projection {
    const start = this.#peek();
    if (this.#acceptPunct('*')) {
      return { kind: 'star', span: this.#spanFrom(start) };
    }

    const items = [this.#projectionItem()];
    while (this.#acceptPunct(',')) {
      items.push(this.#projectionItem());
    }
    return { kind: 'items', items, span: this.#spanFrom(start) };
  }

  #projectionItem(): ProjectionItem {
    const start = this.#peek();
    const fn = start.kind === 'keyword' ? AGGREGATE_FUNCTIONS[start.text] : undefined;
    if (fn) {
      this.#next();
      this.#expectPunct('(');
      let path: Path | undefined;
      if (fn === 'count') {
        this.#expectPunct('*');
      } else {
        path = this.#path();
      }
      this.#expectPunct(')');
      const name = this.#acceptKeyword('AS') ? this.#identifier('name') : undefined;
      return { kind: 'aggregate', fn, path, name, span: this.#spanFrom(start) };
    }

    if (start.kind !== 'ident') {
      this.#fail(['*', 'alias', 'path', 'COUNT', 'MIN', 'MAX', 'SUM'], start);
    }
    if (this.#isPunct('(', 1)) {
      this.#unsupported(`${this.#raw(start).toUpperCase()}()`, start);
    }
    if (this.#isPunct('.', 1)) {
      const path = this.#path();
      return { kind: 'path', path, span: path.span };
    }
    this.#next();
    return { kind: 'alias', alias: start.text, span: start.span };
  }

  #fromItem(): FromItem {
    const start = this.#peek();
    if (this.#acceptPunct('/')) {
      const typename = this.#typename();
      return { kind: 'type', typename, alias: this.#alias(), span: this.#spanFrom(start) };
    }

    if (this.#acceptKeyword('ANY')) {
      return { kind: 'any', alias: this.#alias(), span: this.#spanFrom(start) };
    }

    if (start.kind === 'keyword' && (start.text === 'CHILDREN' || start.text === 'PARENT')) {
      this.#next();
      this.#expectPunct('(');
      const of = this.#identifier('alias');
      this.#expectPunct(')');
      return {
        kind: 'hierarchy',
        fn: start.text === 'CHILDREN' ? 'children' : 'parent',
        of,
        alias: this.#alias(),
        span: this.#spanFrom(start),
      };
    }

    if (start.kind !== 'ident') {
      this.#fail(['/', 'ANY', 'CHILDREN', 'PARENT', 'alias'], start);
    }

    if (this.#isPunct('(', 1)) {
      this.#unsupported(`${this.#raw(start).toUpperCase()}()`, start);
    }
    if (this.#isPunct('.', 1)) {
      const path = this.#path();
      if (this.#isPunct('(')) {
        this.#unsupported('method invocation', this.#peek());
      }
      return { kind: 'path', path, alias: this.#alias(), span: this.#spanFrom(start) };
    }

    this.#next();
    const outgoing = this.#acceptPunct('-[');
    if (!outgoing && !this.#acceptPunct('<-[')) {
      this.#fail(['.', '-[', '<-['], this.#peek());
    }

    let relationAlias: string | undefined;
    let typename: string | undefined;
    if (this.#peek().kind === 'ident' && this.#isPunct(':', 1)) {
      relationAlias = this.#identifier('alias');
      this.#expectPunct(':');
    }
    // A typename may be a keyword, as `/Parent` is; only the relation's alias must be a plain name.
    if (this.#peek().kind === 'ident' || this.#peek().kind === 'keyword') {
      typename = this.#typename();
    }
    this.#expectPunct(outgoing ? ']->' : ']-');
    return {
      kind: 'relation',
      from: start.text,
      direction: outgoing ? 'outgoing' : 'incoming',
      typename,
      relationAlias,
      alias: this.#alias(),
      span: this.#spanFrom(start),
    };
  }

  #expr(): Expr {
    const start = this.#peek();
    const operands = [this.#and()];
    while (this.#acceptKeyword('OR')) {
      operands.push(this.#and());
    }
    // Flattened so `(a OR b) OR c` and `a OR b OR c` are one statement, as the printer writes them.
    const flat = operands.flatMap((operand) => (operand.kind === 'or' ? operand.operands : [operand]));
    return flat.length === 1 ? flat[0] : { kind: 'or', operands: flat, span: this.#spanFrom(start) };
  }

  #and(): Expr {
    const start = this.#peek();
    const operands = [this.#not()];
    while (this.#acceptKeyword('AND')) {
      operands.push(this.#not());
    }
    const flat = operands.flatMap((operand) => (operand.kind === 'and' ? operand.operands : [operand]));
    return flat.length === 1 ? flat[0] : { kind: 'and', operands: flat, span: this.#spanFrom(start) };
  }

  #not(): Expr {
    const start = this.#peek();
    if (this.#acceptKeyword('NOT')) {
      const operand = this.#nested(start, () => this.#not());
      return { kind: 'not', operand, span: this.#spanFrom(start) };
    }
    return this.#predicate();
  }

  #predicate(): Expr {
    const start = this.#peek();
    if (this.#acceptPunct('(')) {
      const inner = this.#nested(start, () => this.#expr());
      this.#expectPunct(')');
      return inner;
    }

    if (start.kind === 'keyword') {
      switch (start.text) {
        case 'IS_DEFINED':
        case 'IS_UNDEFINED': {
          this.#next();
          this.#expectPunct('(');
          const path = this.#path();
          this.#expectPunct(')');
          return { kind: 'defined', path, defined: start.text === 'IS_DEFINED', span: this.#spanFrom(start) };
        }
        case 'HAS_TAG':
        case 'MATCHES': {
          this.#next();
          this.#expectPunct('(');
          const alias = this.#identifier('alias');
          this.#expectPunct(',');
          const value = this.#string();
          this.#expectPunct(')');
          return start.text === 'HAS_TAG'
            ? { kind: 'has-tag', alias, tag: value, span: this.#spanFrom(start) }
            : { kind: 'matches', alias, text: value, span: this.#spanFrom(start) };
        }
      }
    }

    if (start.kind !== 'ident') {
      this.#fail(['(', 'NOT', 'path', 'IS_DEFINED', 'IS_UNDEFINED', 'HAS_TAG', 'MATCHES'], start);
    }
    if (this.#isPunct('(', 1)) {
      this.#unsupported(`${this.#raw(start).toUpperCase()}()`, start);
    }

    const path = this.#path();
    const operatorToken = this.#peek();
    if (this.#isPunct('(')) {
      this.#unsupported('method invocation', operatorToken);
    }
    if (operatorToken.kind === 'ident' && operatorToken.text.toUpperCase() === 'LIKE') {
      this.#unsupported('LIKE', operatorToken);
    }

    if (this.#acceptKeyword('IN')) {
      if (this.#acceptKeyword('SET')) {
        this.#expectPunct('(');
        const values = [this.#value()];
        while (this.#acceptPunct(',')) {
          values.push(this.#value());
        }
        this.#expectPunct(')');
        return { kind: 'in-set', path, values, span: this.#spanFrom(start) };
      }

      const open = this.#expectPunct('(', ['SET', '(']);
      const query = this.#nested(open, () => this.#select());
      this.#expectPunct(')');
      return { kind: 'in-query', path, query, span: this.#spanFrom(start) };
    }

    const operator = operatorToken.kind === 'punct' ? COMPARE_OPERATORS[operatorToken.text] : undefined;
    if (!operator) {
      this.#fail(['=', '<>', '!=', '<', '<=', '>', '>=', 'IN'], operatorToken);
    }
    this.#next();
    const value = this.#value();
    return { kind: 'compare', path, operator, value, span: this.#spanFrom(start) };
  }

  #value(): Value {
    const token = this.#peek();
    if (token.kind === 'string') {
      this.#next();
      return { kind: 'literal', value: token.text, span: token.span };
    }
    if (token.kind === 'number') {
      this.#next();
      return { kind: 'literal', value: this.#finite(token), span: token.span };
    }
    if (token.kind === 'keyword' && (token.text === 'TRUE' || token.text === 'FALSE')) {
      this.#next();
      return { kind: 'literal', value: token.text === 'TRUE', span: token.span };
    }
    if (token.kind === 'keyword' && token.text === 'NULL') {
      this.#next();
      return { kind: 'literal', value: null, span: token.span };
    }
    if (this.#acceptPunct('$')) {
      const index = this.#peek();
      if (index.kind !== 'number' || !/^[1-9][0-9]*$/.test(index.text)) {
        this.#fail(['parameter number'], index);
      }
      this.#next();
      return { kind: 'param', index: this.#finite(index), span: this.#spanFrom(token) };
    }
    return this.#fail(['string', 'number', 'TRUE', 'FALSE', 'NULL', '$'], token);
  }

  #orderTerm(): OrderTerm {
    const start = this.#peek();
    const target = this.#isPunct('.', 1) ? this.#path() : { name: this.#identifier('path'), span: start.span };
    let direction: OrderTerm['direction'] = 'asc';
    if (this.#acceptKeyword('DESC')) {
      direction = 'desc';
    } else {
      this.#acceptKeyword('ASC');
    }
    return { target, direction, span: this.#spanFrom(start) };
  }

  #path(): Path {
    const start = this.#peek();
    const alias = this.#identifier('path');
    this.#expectPunct('.');
    const segments = [this.#name()];
    while (this.#isPunct('.')) {
      this.#next();
      segments.push(this.#name());
    }
    return { alias, segments, span: this.#spanFrom(start) };
  }

  #typename(): string {
    const parts = [this.#name('typename')];
    while (this.#isPunct('.')) {
      this.#next();
      parts.push(this.#name('typename'));
    }
    return parts.join('.');
  }

  #alias(): string {
    this.#acceptKeyword('AS');
    return this.#identifier('alias');
  }

  /** A property or type name; a keyword is allowed here, since `p.count` and `t.parent` are properties. */
  #name(expected = 'property'): string {
    const token = this.#peek();
    if (token.kind !== 'ident' && token.kind !== 'keyword') {
      this.#fail([expected], token);
    }
    this.#next();
    return this.#raw(token);
  }

  #identifier(expected: string): string {
    const token = this.#peek();
    if (token.kind !== 'ident') {
      this.#fail([expected], token);
    }
    this.#next();
    return token.text;
  }

  #string(): string {
    const token = this.#peek();
    if (token.kind !== 'string') {
      this.#fail(['string'], token);
    }
    this.#next();
    return token.text;
  }

  #count(): number {
    const token = this.#peek();
    if (token.kind !== 'number' || !/^[0-9]+$/.test(token.text)) {
      this.#fail(['non-negative integer'], token);
    }
    this.#next();
    return this.#finite(token);
  }

  /** The token's value; digits past the double range read as infinity, which no text can spell back. */
  #finite(token: Token): number {
    const value = Number(token.text);
    if (!Number.isFinite(value)) {
      throw new ParseError({
        message: 'the number is too large',
        expected: [],
        found: this.#raw(token),
        span: token.span,
      });
    }
    return value;
  }

  #nested<T>(token: Token, parse: () => T): T {
    if (this.#depth >= MAX_DEPTH) {
      throw new ParseError({
        message: `nesting deeper than ${MAX_DEPTH} levels is not supported`,
        expected: [],
        found: this.#raw(token),
        span: token.span,
      });
    }
    this.#depth++;
    try {
      return parse();
    } finally {
      this.#depth--;
    }
  }

  #peek(ahead = 0): Token {
    return this._tokens[Math.min(this.#position + ahead, this._tokens.length - 1)];
  }

  #isPunct(punct: string, ahead = 0): boolean {
    const token = this.#peek(ahead);
    return token.kind === 'punct' && token.text === punct;
  }

  #next(): Token {
    const token = this.#peek();
    if (token.kind !== 'eof') {
      this.#position++;
    }
    return token;
  }

  #acceptKeyword(keyword: string): Token | undefined {
    const token = this.#peek();
    if (token.kind === 'keyword' && token.text === keyword) {
      return this.#next();
    }
    return undefined;
  }

  #expectKeyword(keyword: string): Token {
    return this.#acceptKeyword(keyword) ?? this.#fail([keyword], this.#peek());
  }

  #acceptPunct(punct: string): Token | undefined {
    const token = this.#peek();
    if (token.kind === 'punct' && token.text === punct) {
      return this.#next();
    }
    return undefined;
  }

  #expectPunct(punct: string, expected: string[] = [punct]): Token {
    return this.#acceptPunct(punct) ?? this.#fail(expected, this.#peek());
  }

  #raw(token: Token): string {
    return this._text.slice(token.span.offset, token.span.offset + token.span.length);
  }

  /** The span from `start` to the end of the last token consumed. */
  #spanFrom(start: Token): Span {
    const last = this._tokens[Math.max(this.#position - 1, 0)];
    const end = Math.max(last.span.offset + last.span.length, start.span.offset + start.span.length);
    return { ...start.span, length: end - start.span.offset };
  }

  #fail(expected: string[], token: Token): never {
    const found = token.kind === 'eof' ? 'end of query' : this.#raw(token);
    throw new ParseError({
      message: `expected ${expected.join(' or ')}, found ${found}`,
      expected,
      found,
      span: token.span,
    });
  }

  #unsupported(feature: string, token: Token): never {
    throw new ParseError({
      message: `${feature} is not supported`,
      expected: [],
      found: this.#raw(token),
      span: token.span,
    });
  }
}
