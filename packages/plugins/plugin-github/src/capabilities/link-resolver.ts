//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Credential from '@dxos/compute/Credential';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, Filter, Obj } from '@dxos/echo';
import { Connection } from '@dxos/link';
import { log } from '@dxos/log';
import * as PreviewCapabilities from '@dxos/plugin-preview/PreviewCapabilities';
import { Issue, PullRequest, Repo } from '@dxos/types';

import { GitHubCapabilities } from '#types';

import { GITHUB_CONNECTOR_IDS } from '../constants.ts';
import { type GitHubLink, githubLinkIcon, parseGitHubLink } from '../extensions/index.ts';
import { findPullRequests } from '../operations/pull-request.ts';
import {
  applyPullRequestFields,
  copyReviews,
  newestPullRequest,
  pullFields,
  toPullRequestProps,
} from '../pull-request.ts';
import { GitHubApi } from '../services/index.ts';
import { canWriteSpace, writeContext } from './writable.ts';

/**
 * Resolves a GitHub repository, pull-request or issue URL to an in-memory `Repo`, `PullRequest` or
 * `Issue` for the preview popover. The object comes from the contributed `LinkSource` when a host provides one and
 * from the GitHub API otherwise; either way it is built, not stored — a preview is not a sync.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const capabilities = yield* Capability.Service;
    return Capability.contribute(PreviewCapabilities.LinkResolver, [
      {
        match: (url) => parseGitHubLink(url) !== undefined,
        // How GitHub itself shortens a bare reference: the number, or the repository's full name.
        label: (url) => {
          const link = parseGitHubLink(url);
          return link && (link.number !== undefined ? `#${link.number}` : `${link.owner}/${link.repo}`);
        },
        icon: githubLinkIcon,
        resolve: ({ eid }, context) =>
          Effect.gen(function* () {
            const link = parseGitHubLink(eid);
            if (!link) {
              return undefined;
            }
            const [serviceBroker] = capabilities.getAll(Capabilities.ServiceBroker);
            const [
              source = fetchFromGitHub(serviceBroker, (db) => canWriteSpace(writeContext(capabilities), db.spaceId)),
            ] = capabilities.getAll(GitHubCapabilities.LinkSource);
            const object = yield* source(link, context);
            return (
              object && { label: Repo.instanceOf(object) ? Repo.fullName(object) : Issue.reference(object), object }
            );
          }),
      },
    ]);
  }),
);

/**
 * The default source: each of the space's GitHub connection tokens in turn — a space can hold
 * several, and only some may reach a private repository — then anonymous, which reaches a public one.
 */
const fetchFromGitHub =
  (
    serviceBroker: ServiceBroker.ServiceBroker | undefined,
    canWrite: (db: Database.Database) => boolean,
  ): GitHubCapabilities.GitHubLinkSource =>
  (link, { db }) =>
    Effect.gen(function* () {
      const tokens = db ? yield* connectionTokens(db, serviceBroker) : [];
      for (const token of [...tokens, '']) {
        const object = yield* fetchLink(link, db && { db, canWrite: canWrite(db) }).pipe(
          Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token })),
          Effect.tapError((error) =>
            Effect.sync(() => log.warn('github link preview failed', { url: link.url, error })),
          ),
          Effect.catch(() => Effect.succeed(undefined)),
        );
        if (object) {
          return object;
        }
      }
      return undefined;
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.catch(() => Effect.succeed(undefined)),
    );

/**
 * The tokens of the space's GitHub connections, in query order, skipping one whose token cannot be
 * resolved (an app connection EDGE will not mint for, or with no credentials service to ask).
 */
export const connectionTokens = (
  db: NonNullable<PreviewCapabilities.PreviewLinkContext['db']>,
  serviceBroker: ServiceBroker.ServiceBroker | undefined,
) =>
  Effect.gen(function* () {
    const credentials = serviceBroker
      ? ServiceBroker.provide({ space: db.spaceId }, Credential.CredentialsService).pipe(
          Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, serviceBroker)),
          Layer.catchCause(() => NO_CREDENTIALS),
        )
      : NO_CREDENTIALS;
    const connections = yield* Database.query(Filter.type(Connection.Connection)).run;
    const tokens: string[] = [];
    for (const connection of connections) {
      if (!connection.connectorId || !GITHUB_CONNECTOR_IDS.includes(connection.connectorId)) {
        continue;
      }
      const accessToken = yield* Database.load(Connection.getAccessToken(connection)).pipe(
        Effect.orElseSucceed(() => undefined),
      );
      if (!accessToken) {
        continue;
      }
      const token = yield* GitHubApi.resolveToken(accessToken).pipe(
        Effect.provide(credentials),
        Effect.catchTag('GitHubConnectionUnavailableError', (error) =>
          Effect.sync(() => {
            log.info('github preview skipping a connection with no usable token', { error });
            return '';
          }),
        ),
      );
      if (token) {
        tokens.push(token);
      }
    }
    return tokens;
  }).pipe(Effect.provide(Database.layer(db)));

/** Answers no credential, so a custodied token cannot be resolved where no credentials service is reachable. */
const NO_CREDENTIALS = Layer.succeed(Credential.CredentialsService, {
  queryCredentials: async () => [],
  getCredential: async () => {
    throw new Error('No credentials service.');
  },
});

/** The space a preview is shown in, and whether its stored pull requests may be brought up to date. */
type PreviewSpace = { db: Database.Database; canWrite: boolean };

/** The object a link names. */
const fetchLink = (link: GitHubLink, space: PreviewSpace | undefined) =>
  Effect.gen(function* () {
    const { owner, repo, number } = link;
    if (link.kind === 'repo' || number === undefined) {
      return toRepo(link, yield* GitHubApi.fetchRepo(owner, repo));
    }
    if (link.kind === 'pull') {
      return yield* resolvePullRequestPreview(link, yield* GitHubApi.fetchPullRequest(owner, repo, number), space);
    }
    const issue = yield* GitHubApi.fetchIssue(owner, repo, number);
    // The issue endpoint answers for a pull request's number too; only the pull endpoint has its diff.
    if (issue.pull_request) {
      return yield* resolvePullRequestPreview(link, yield* GitHubApi.fetchPullRequest(owner, repo, number), space);
    }
    return toIssue(link, issue);
  });

/**
 * Builds the preview `PullRequest` without storing a new object (`F-8.2`), while updating any `PullRequest`
 * a writable space already holds for the same coordinates so stale stored state heals on preview.
 */
export const resolvePullRequestPreview = (
  link: GitHubLink,
  pull: GitHubApi.GitHubPull,
  space: PreviewSpace | undefined,
) =>
  Effect.gen(function* () {
    const preview = toPullRequest(link, pull);
    if (space) {
      const stored = yield* findPullRequests(preview).pipe(
        Effect.provide(Database.layer(space.db)),
        Effect.catch(() => Effect.succeed([])),
      );
      if (space.canWrite) {
        stored.forEach((pullRequest) => applyPullRequestFields(pullRequest, pullFields(pull)));
      }
      // Whether they prove an approval of the head this read reports is for `getApproval` to say.
      const { reviews } = newestPullRequest(stored) ?? {};
      if (reviews) {
        Obj.update(preview, (preview) => {
          preview.reviews = copyReviews(reviews);
        });
      }
    }
    return preview;
  });

const toRepo = ({ owner, url }: GitHubLink, repo: GitHubApi.GitHubRepo): Repo.Repo =>
  Repo.make({
    owner,
    name: repo.name,
    url: repo.html_url ?? url,
    description: repo.description ?? undefined,
    defaultBranch: repo.default_branch ?? undefined,
  });

const toIssue = ({ owner, repo, number = 0, url }: GitHubLink, issue: GitHubApi.GitHubIssue): Issue.Issue =>
  Issue.make({
    owner,
    repo,
    number,
    title: issue.title,
    url: issue.html_url ?? url,
    state: issue.state === 'closed' ? 'closed' : 'open',
    author: issue.user?.login,
    description: issue.body ?? undefined,
    labels: issue.labels?.map((label) => label.name),
  });

const toPullRequest = (
  { owner, repo, number = 0, url }: GitHubLink,
  pull: GitHubApi.GitHubPull,
): PullRequest.PullRequest => PullRequest.make(toPullRequestProps({ owner, repo, number, url }, pull));
