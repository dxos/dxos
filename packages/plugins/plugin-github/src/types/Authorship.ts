//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { DXN, Type } from '@dxos/echo';
import { Issue, Person, PullRequest } from '@dxos/types';

// A relation has one type at each end, so an issue and a pull request have a relation each.

/** From an issue to the account that opened it. */
export class IssueAuthor extends Type.makeRelation<IssueAuthor>(DXN.make('org.dxos.relation.issueAuthor', '0.1.0'))({
  source: Issue.Issue,
  target: Person.Person,
})(Schema.Struct({}).pipe(Schema.annotate({ description: 'The account that opened an issue.' }))) {}

/** From a pull request to the account that opened it. */
export class PullRequestAuthor extends Type.makeRelation<PullRequestAuthor>(
  DXN.make('org.dxos.relation.pullRequestAuthor', '0.1.0'),
)({
  source: PullRequest.PullRequest,
  target: Person.Person,
})(Schema.Struct({}).pipe(Schema.annotate({ description: 'The account that opened a pull request.' }))) {}
