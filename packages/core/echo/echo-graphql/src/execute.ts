//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import {
  type DocumentNode,
  type ExecutionResult,
  type FieldNode,
  type FragmentDefinitionNode,
  GraphQLError,
  type GraphQLSchema,
  Kind,
  type OperationDefinitionNode,
  type SelectionSetNode,
  execute as executeDocument,
  getArgumentValues,
  getVariableValues,
  parse,
  validate,
} from 'graphql';

import { type Database, Query } from '@dxos/echo';

import { QueryError } from './errors.ts';
import { rootQuery } from './plan.ts';
import { getModel } from './schema.ts';

export type QueryOptions = {
  /** Values for the `$name` variables the text declares. */
  readonly variables?: { readonly [name: string]: unknown };
  /** Which operation to run, when the text holds several. */
  readonly operationName?: string;
};

/**
 * One root field of a query, with the ECHO query that answers it.
 */
export type RootQuery = {
  /** The key the field's result has in `data`: its alias, else its name. */
  readonly key: string;
  readonly field: string;
  readonly query: Query.Any;
};

const queryError = (errors: readonly GraphQLError[]): QueryError => {
  const problems = errors.map((error) => ({ message: error.message, location: error.locations?.[0] }));
  return new QueryError({
    message: problems[0]?.message ?? 'invalid query',
    location: problems[0]?.location,
    problems,
  });
};

const fail = (message: string): Result.Result<never, QueryError> =>
  Result.fail(new QueryError({ message, problems: [{ message }] }));

/**
 * Parses the text and checks it against the schema.
 */
export const parseQuery = (schema: GraphQLSchema, text: string): Result.Result<DocumentNode, QueryError> => {
  const parsed = Result.try({ try: () => parse(text), catch: (error) => error });
  if (Result.isFailure(parsed)) {
    const error = parsed.failure;
    return error instanceof Error && 'locations' in error && 'nodes' in error
      ? Result.fail(
          new QueryError({
            message: error.message,
            location: locationOf(error.locations),
            problems: [{ message: error.message, location: locationOf(error.locations) }],
          }),
        )
      : fail(String(error));
  }
  const errors = validate(schema, parsed.success);
  return errors.length > 0 ? Result.fail(queryError(errors)) : Result.succeed(parsed.success);
};

const locationOf = (locations: unknown): { line: number; column: number } | undefined => {
  const first: unknown = Array.isArray(locations) ? locations[0] : undefined;
  if (typeof first !== 'object' || first === null) {
    return undefined;
  }
  const line: unknown = Reflect.get(first, 'line');
  const column: unknown = Reflect.get(first, 'column');
  return typeof line === 'number' && typeof column === 'number' ? { line, column } : undefined;
};

/**
 * The ECHO query behind each root field of the text; a nested field is resolved from its parent as the
 * result is read, so it has no query here.
 */
export const compile = (
  schema: GraphQLSchema,
  text: string,
  options: QueryOptions = {},
): Result.Result<RootQuery[], QueryError> => {
  const model = getModel(schema);
  const root = schema.getQueryType();
  if (!model || !root) {
    return fail('the schema was not built from ECHO types');
  }
  const document = parseQuery(schema, text);
  if (Result.isFailure(document)) {
    return Result.fail(document.failure);
  }

  const operations = document.success.definitions.filter(
    (definition): definition is OperationDefinitionNode => definition.kind === Kind.OPERATION_DEFINITION,
  );
  const operation = options.operationName
    ? operations.find((candidate) => candidate.name?.value === options.operationName)
    : operations.length === 1
      ? operations[0]
      : undefined;
  if (!operation) {
    return fail(operations.length > 1 ? 'name the operation to run' : 'the text has no operation');
  }
  if (operation.operation !== 'query') {
    return fail(`${operation.operation} is not supported; only query is`);
  }
  const variables = getVariableValues(schema, operation.variableDefinitions ?? [], options.variables ?? {});
  if (variables.errors) {
    return Result.fail(queryError(variables.errors));
  }

  const fragments = new Map<string, FragmentDefinitionNode>();
  for (const definition of document.success.definitions) {
    if (definition.kind === Kind.FRAGMENT_DEFINITION) {
      fragments.set(definition.name.value, definition);
    }
  }
  const rootFields = (selections: SelectionSetNode): FieldNode[] =>
    selections.selections.flatMap((selection) => {
      switch (selection.kind) {
        case Kind.FIELD:
          return [selection];
        case Kind.INLINE_FRAGMENT:
          return rootFields(selection.selectionSet);
        case Kind.FRAGMENT_SPREAD: {
          const fragment = fragments.get(selection.name.value);
          return fragment ? rootFields(fragment.selectionSet) : [];
        }
      }
    });

  const queries: RootQuery[] = [];
  const definitions = root.getFields();
  for (const node of rootFields(operation.selectionSet)) {
    const definition = definitions[node.name.value];
    const entry = [...model.values()].find((candidate) => candidate.root === node.name.value);
    if (!definition || !entry) {
      continue;
    }
    const args = Result.try({
      try: () => getArgumentValues(definition, node, variables.variableValues),
      catch: (error) => error,
    });
    if (Result.isFailure(args)) {
      return fail(args.failure instanceof Error ? args.failure.message : String(args.failure));
    }
    queries.push({
      key: node.alias?.value ?? node.name.value,
      field: node.name.value,
      query: Query.fromAst(rootQuery(entry, args.success)),
    });
  }
  return Result.succeed(queries);
};

/**
 * Runs the text against the database. It always succeeds with the GraphQL result: a problem with the text
 * or with one field is in its `errors`, beside whatever `data` could still be read.
 */
export const execute = (
  schema: GraphQLSchema,
  db: Database.Database,
  text: string,
  options: QueryOptions = {},
): Effect.Effect<ExecutionResult> => {
  const document = parseQuery(schema, text);
  if (Result.isFailure(document)) {
    return Effect.succeed({ errors: document.failure.problems.map(({ message }) => new GraphQLError(message)) });
  }
  return Effect.promise(async () =>
    executeDocument({
      schema,
      document: document.success,
      contextValue: { db },
      variableValues: options.variables,
      operationName: options.operationName,
    }),
  );
};
