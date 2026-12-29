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
  GraphQLIncludeDirective,
  type GraphQLSchema,
  GraphQLSkipDirective,
  Kind,
  type OperationDefinitionNode,
  type SelectionNode,
  type SelectionSetNode,
  execute as executeDocument,
  getArgumentValues,
  getDirectiveValues,
  getVariableValues,
  parse,
  validate,
} from 'graphql';

import { type Database, Query } from '@dxos/echo';

import { makeBatcher } from './batch.ts';
import { QueryError } from './errors.ts';
import { rootQuery } from './plan.ts';
import { getModel } from './schema.ts';

export type QueryOptions = {
  /** Values for the `$name` variables the text declares. */
  readonly variables?: { readonly [name: string]: unknown };
  /** Which operation to run, when the text holds several. */
  readonly operationName?: string;
  /**
   * The fewest objects a derived list field with a `limit` asks for, for all its parents together; 100 unless set.
   * It asks for `offset + limit` of each parent when that is more, so `max(parents * (offset + limit), batchLimit)`.
   * A field whose answer holds that many is named in `extensions.truncated` of the result, as a parent may then
   * hold fewer children than it has. A field with one parent asks for its own offset and limit and is never named.
   */
  readonly batchLimit?: number;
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

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Parses and validates; graphql-js throws from both, on a syntax error and on a schema it cannot check against. */
const check = (schema: GraphQLSchema, text: string): Result.Result<DocumentNode, readonly GraphQLError[]> =>
  Result.try({
    try: () => {
      const document = parse(text);
      return { document, errors: validate(schema, document) };
    },
    catch: (error) => [error instanceof GraphQLError ? error : new GraphQLError(messageOf(error))],
  }).pipe(
    Result.flatMap(({ document, errors }) => (errors.length > 0 ? Result.fail(errors) : Result.succeed(document))),
  );

/**
 * Parses the text and checks it against the schema.
 */
export const parseQuery = (schema: GraphQLSchema, text: string): Result.Result<DocumentNode, QueryError> =>
  Result.mapError(check(schema, text), queryError);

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
  const coerced = variables.variableValues;
  const included = (node: SelectionNode): boolean =>
    getDirectiveValues(GraphQLSkipDirective, node, coerced)?.if !== true &&
    getDirectiveValues(GraphQLIncludeDirective, node, coerced)?.if !== false;

  // As the executor collects fields: one per response key, each fragment read once.
  const nodes = new Map<string, FieldNode>();
  const visited = new Set<string>();
  const collect = (selections: SelectionSetNode): void => {
    for (const selection of selections.selections) {
      if (!included(selection)) {
        continue;
      }
      switch (selection.kind) {
        case Kind.FIELD: {
          const key = selection.alias?.value ?? selection.name.value;
          if (!nodes.has(key)) {
            nodes.set(key, selection);
          }
          break;
        }
        case Kind.INLINE_FRAGMENT:
          collect(selection.selectionSet);
          break;
        case Kind.FRAGMENT_SPREAD: {
          const fragment = fragments.get(selection.name.value);
          if (fragment && !visited.has(selection.name.value)) {
            visited.add(selection.name.value);
            collect(fragment.selectionSet);
          }
          break;
        }
      }
    }
  };

  const queries: RootQuery[] = [];
  const definitions = root.getFields();
  const planned = Result.try({
    try: () => {
      collect(operation.selectionSet);
      for (const [key, node] of nodes) {
        const definition = definitions[node.name.value];
        const entry = [...model.values()].find((candidate) => candidate.root === node.name.value);
        if (definition && entry) {
          const args = getArgumentValues(definition, node, coerced);
          queries.push({ key, field: node.name.value, query: Query.fromAst(rootQuery(entry, args)) });
        }
      }
    },
    catch: messageOf,
  });
  if (Result.isFailure(planned)) {
    return fail(planned.failure);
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
  const document = check(schema, text);
  if (Result.isFailure(document)) {
    return Effect.succeed({ errors: document.failure });
  }
  const model = getModel(schema);
  return Effect.promise(async () => {
    // Made for each run, so that a second run of the effect does not report what the first cut.
    const batcher = model && makeBatcher(model, options.batchLimit);
    const result = await executeDocument({
      schema,
      document: document.success,
      contextValue: { db, batcher },
      variableValues: options.variables,
      operationName: options.operationName,
    });
    const truncated = [...(batcher?.truncated ?? [])];
    return truncated.length > 0 ? { ...result, extensions: { ...result.extensions, truncated } } : result;
  });
};
