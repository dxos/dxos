//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { ViewState } from '@dxos/react-ui-attention/types';

/** A line of a changed file, on the side of the diff GitHub's `L` (before) or `R` (after) names. */
export const Line = Schema.Struct({
  side: Schema.Literals(['before', 'after']),
  line: Schema.Number,
});
export type Line = Schema.Schema.Type<typeof Line>;

/** The part of a pull request a link points at. */
export const PullRequestTarget = Schema.Struct({
  /** The link is into the changed files, rather than the conversation. */
  files: Schema.optional(Schema.Boolean),
  /** SHA-256 of the file's path in hex, which is how GitHub's anchors name a file. */
  fileHash: Schema.optional(Schema.String),
  line: Schema.optional(Line),
});
export type PullRequestTarget = Schema.Schema.Type<typeof PullRequestTarget>;

/** The part a pull request's article should show next, keyed by the pull request's id; the article clears it. */
export const aspect: ViewState.Aspect<PullRequestTarget> = ViewState.define<PullRequestTarget>({
  key: 'github-pull-request-target',
  backend: 'memory',
  schema: PullRequestTarget,
  defaultValue: (): PullRequestTarget => ({}),
});
