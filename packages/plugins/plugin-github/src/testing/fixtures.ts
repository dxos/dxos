//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { random } from '@dxos/random';
import { Issue, PullRequest, Repo } from '@dxos/types';

import { type GitHubCapabilities } from '#types';

import { type GitHubLink } from '../extensions/index.ts';

// Kept out of the story modules: react-refresh only fast-refreshes a module whose exports are all
// components, so factories exported beside a story force a full page reload on every edit.

/** Deterministic per link, so a re-hover shows the same fixture. */
const seedFor = (link: GitHubLink) =>
  random.seed(link.url.split('').reduce((acc: number, char: string) => acc + char.charCodeAt(0), 1));

/** A repository fixture for a link, deterministic per URL. */
export const createRepo = (
  link: GitHubLink = { owner: 'dxos', repo: 'dxos', kind: 'repo', url: 'https://github.com/dxos/dxos' },
): Repo.Repo => {
  seedFor(link);
  return Repo.make({
    owner: link.owner,
    name: link.repo,
    url: link.url,
    description: random.lorem.paragraph(),
    defaultBranch: 'main',
  });
};

/** An issue fixture for a link, deterministic per URL. */
export const createIssue = (
  link: GitHubLink = {
    owner: 'dxos',
    repo: 'dxos',
    kind: 'issue',
    number: 1,
    url: 'https://github.com/dxos/dxos/issues/1',
  },
): Issue.Issue => {
  seedFor(link);
  return Issue.make({
    owner: link.owner,
    repo: link.repo,
    number: link.number ?? 0,
    url: link.url,
    title: random.lorem.sentence(),
    state: random.helpers.arrayElement(['open', 'closed'] as const),
    author: random.person.fullName(),
    description: random.lorem.paragraph(),
    labels: ['bug', 'editor'],
  });
};

/** A pull-request fixture for a link, deterministic per URL. */
export const createPullRequest = (
  link: GitHubLink = {
    owner: 'dxos',
    repo: 'dxos',
    kind: 'pull',
    number: 13007,
    url: 'https://github.com/dxos/dxos/pull/13007',
  },
): PullRequest.PullRequest => {
  seedFor(link);
  return PullRequest.make({
    owner: link.owner,
    repo: link.repo,
    number: link.number ?? 0,
    url: link.url,
    title: random.lorem.sentence(),
    state: random.helpers.arrayElement(['open', 'merged', 'draft', 'closed'] as const),
    author: random.person.fullName(),
    description: random.lorem.paragraph(),
    baseBranch: 'main',
    headBranch: `${random.lorem.word()}/${random.lorem.word()}`,
    additions: random.number.int({ min: 5, max: 900 }),
    deletions: random.number.int({ min: 0, max: 400 }),
  });
};

/** Head commit of the {@link APPROVAL_FIXTURES}. */
export const FIXTURE_HEAD = 'a'.repeat(40);

const verdict = (login: string, state: PullRequest.Verdict['state'], commit = FIXTURE_HEAD): PullRequest.Verdict => ({
  login,
  state,
  at: '2026-12-27T20:03:35Z',
  commit,
});

/** When GitHub last changed a pull request of the {@link APPROVAL_FIXTURES}. */
export const FIXTURE_UPDATED_AT = '2026-12-27T20:03:35Z';

const reviews = (...verdicts: PullRequest.Verdict[]): PullRequest.Reviews => ({
  headSha: FIXTURE_HEAD,
  updatedAt: FIXTURE_UPDATED_AT,
  complete: true,
  verdicts,
});

/** The reviews behind each way a pull request can stand with the people who answered it. */
export const APPROVAL_FIXTURES = {
  none: reviews(),
  approved: reviews(verdict('dmaretskyi', 'approved')),
  outdated: reviews(verdict('dmaretskyi', 'approved', 'b'.repeat(40))),
  unconfirmed: { ...reviews(verdict('dmaretskyi', 'approved')), complete: false },
  changesRequested: reviews(verdict('dmaretskyi', 'approved'), verdict('wittjosiah', 'changes_requested')),
} satisfies Record<string, PullRequest.Reviews>;

/** A repository the fixture source cannot reach, standing in for a private one the space holds no token for. */
export const UNREACHABLE_REPO = 'private';

/** A `LinkSource` answering from fixtures, so a story exercises the resolver without the network. */
export const fixtureLinkSource: GitHubCapabilities.GitHubLinkSource = (link) =>
  Effect.succeed(
    link.repo === UNREACHABLE_REPO
      ? undefined
      : link.kind === 'repo'
        ? createRepo(link)
        : link.kind === 'pull'
          ? createPullRequest(link)
          : createIssue(link),
  );
