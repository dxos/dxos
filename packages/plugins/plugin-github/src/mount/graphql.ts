//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import { Database } from '@dxos/echo';
import * as Graphql from '@dxos/echo-graphql';

import * as GitHubMount from './GitHubMount.ts';

/** What a GraphQL query of the GitHub types gave: the tree, and what is wrong or cut in it. */
export type Answer = {
  data?: unknown;
  errors?: string[];
  /** The nested lists that may hold fewer rows than there are, each by its path in the query. */
  truncated?: string[];
};

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Asks the space for its GitHub types in GraphQL, the mounted GitHub among them. */
export const query = (text: string): Effect.Effect<Answer, never, Database.Service> =>
  Effect.gen(function* () {
    const schema = Graphql.makeSchema({ types: GitHubMount.types });
    if (Result.isFailure(schema)) {
      return { errors: [schema.failure.message] };
    }
    const { db } = yield* Database.Service;
    const { data, errors, extensions } = yield* Graphql.execute(schema.success, db, text);
    const truncated = extensions?.truncated;
    return {
      // The executor builds each object on a null prototype, which a tool result does not encode.
      ...(data && { data: JSON.parse(JSON.stringify(data)) }),
      ...(errors && { errors: errors.map((error) => error.message) }),
      ...(isStrings(truncated) && { truncated }),
    };
  });
