//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';

import { type Span } from './ast.ts';

/**
 * The text is not OQL.
 */
export class ParseError extends Data.TaggedError('OqlParseError')<{
  readonly message: string;
  /** The tokens that would have been accepted. */
  readonly expected: readonly string[];
  readonly found: string;
  readonly span: Span;
}> {}

/**
 * A parsed statement has no `Query`; `span` is the node at fault.
 */
export class CompileError extends Data.TaggedError('OqlCompileError')<{
  readonly message: string;
  readonly span: Span;
}> {}

/**
 * One line locating an error for a writer: `line 1, column 23: expected alias, found WHERE`.
 */
export const formatError = (error: ParseError | CompileError): string =>
  `line ${error.span.line}, column ${error.span.column}: ${error.message}`;
