//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';

/**
 * The ECHO types have no GraphQL schema.
 */
export class SchemaError extends Data.TaggedError('GraphqlSchemaError')<{
  readonly message: string;
}> {}

/** Where in the text an error is; both count from 1. */
export type Location = { readonly line: number; readonly column: number };

/**
 * The text is not a query the schema can answer; `message` is the first problem and `problems` lists all.
 */
export class QueryError extends Data.TaggedError('GraphqlQueryError')<{
  readonly message: string;
  readonly location?: Location;
  readonly problems: readonly { readonly message: string; readonly location?: Location }[];
}> {}

/**
 * One line locating an error for a writer: `line 1, column 23: Cannot query field "nam" on type "Person".`.
 */
export const formatError = (error: QueryError): string =>
  error.location ? `line ${error.location.line}, column ${error.location.column}: ${error.message}` : error.message;
