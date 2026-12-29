//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { GitHubOperation } from '#types';

import * as GitHubGraphql from '../mount/graphql.ts';

const handler: Operation.WithHandler<typeof GitHubOperation.QueryGraphql> = GitHubOperation.QueryGraphql.pipe(
  Operation.withHandler(Effect.fn(({ query }) => GitHubGraphql.query(query))),
);

export default handler;
