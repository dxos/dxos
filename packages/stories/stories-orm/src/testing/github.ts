//
// Copyright 2026 DXOS.org
//

import type * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import type * as SqlError from 'effect/sql/SqlError';

import { type GitHubSize, makeGitHubService } from '@dxos/echo-orm/testing';
import * as GitHubMount from '@dxos/plugin-github/GitHubMount';

/** Connects to a GitHub in the page that holds so many rows, takes the requests of the public one and uses no network. */
export const gitHub = (
  fixture: GitHubSize,
): Effect.Effect<GitHubMount.Connection, GitHubMount.AttachError | SqlError.SqlError, Scope.Scope> =>
  GitHubMount.connect({ fetch: makeGitHubService(fixture).fetch });
