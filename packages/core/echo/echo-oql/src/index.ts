//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';

import { type Query } from '@dxos/echo';
import { type QueryLanguage } from '@dxos/echo-query';

import { type Statement } from './ast.ts';
import { type CompileOptions, compile } from './compiler.ts';
import { type CompileError, type ParseError } from './errors.ts';
import { parse } from './parser.ts';
import { print } from './printer.ts';

export type * from './ast.ts';
export { type CompileOptions, compile } from './compiler.ts';
export { CompileError, ParseError, formatError } from './errors.ts';
/** Lezer parser for editors: highlighting only, it never yields a statement. */
export { parser as editorParser } from './gen/oql.ts';
export { KEYWORDS } from './lexer.ts';
export { parse } from './parser.ts';
export { print } from './printer.ts';

/**
 * Parses and compiles OQL text in one step.
 */
export const toQuery = (
  text: string,
  options?: CompileOptions,
): Result.Result<Query.Any, ParseError | CompileError> => {
  const statement = parse(text);
  return Result.isFailure(statement) ? Result.fail(statement.failure) : compile(statement.success, options);
};

/**
 * OQL as the `QueryLanguage` contract, for a caller that takes any single-query language.
 */
export const language: QueryLanguage<Statement, ParseError | CompileError, CompileOptions> = { parse, compile, print };
