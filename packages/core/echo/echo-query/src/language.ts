//
// Copyright 2026 DXOS.org
//

import type * as Result from 'effect/Result';

import { type Query } from '@dxos/echo';

/**
 * A text language whose statement compiles to one ECHO query, as OQL does.
 * A language that answers with a shaped tree instead, as GraphQL does, does not fit it.
 */
export interface QueryLanguage<Statement, Failure, Options = undefined> {
  /** Reads the text; the failure locates the fault. */
  parse(text: string): Result.Result<Statement, Failure>;
  /** Turns a statement into the query the engine runs. */
  compile(statement: Statement, options?: Options): Result.Result<Query.Any, Failure>;
  /** Writes a statement back as text that parses to the same statement. */
  print(statement: Statement): string;
}
