//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import type * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, Obj, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { AccessToken, Connection, Cursor } from '@dxos/link';
import { Milestone, Organization, Person, PullRequest, Repo, Task, TaskSet } from '@dxos/types';

import { approvalCommentBody } from '../approval.ts';
import { resolvePullRequestPreview } from '../capabilities/link-resolver.ts';
import { GITHUB_PROVIDER_ID, GITHUB_SOURCE } from '../constants.ts';
import getPullRequestDiff from './get-pull-request-diff.ts';
import getPullRequestStates from './get-pull-request-states.ts';
import getPullRequestStatus from './get-pull-request-status.ts';
import importPullRequest from './import-pull-request.ts';
import refreshPullRequests from './refresh-pull-requests.ts';
import { queryUnpolledPullRequests, refreshPullRequest, refreshStoredPullRequests, selectFallback } from './refresh.ts';
import submitApproval from './submit-pull-request-approval.ts';
import { syncRepoBinding } from './sync.ts';

//
// A fake api.github.com holding one set of pull requests, served over REST and GraphQL alike.
//

type Verdict = { login: string | null; state: string; at: string; commit?: string; association?: string };
type Comment = { login: string; body: string; at: string; association?: string; editedAt?: string };

type GitHubState = {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed' | 'merged';
  draft: boolean;
  updatedAt: string;
  headSha: string;
  checks: 'SUCCESS' | 'FAILURE' | 'PENDING' | null;
  reviews: Verdict[];
  comments: Comment[];
  /** Whether the conversation is longer than what one answer lists. */
  olderComments?: boolean;
};

/** What the handlers under test may ask for. */
type TestServices =
  | Database.Service
  | Operation.Service
  | Credential.CredentialsService
  | Trace.TraceService
  | HttpClient.HttpClient;

type FakeGitHub = {
  owner: string;
  repo: string;
  pulls: Map<number, GitHubState>;
  /** What the issues delta lists; every pull request unless set. */
  delta?: number[];
  graphqlErrors?: unknown[];
  /** Whether GitHub fails every read of reviews and comments that asks for a conversation. */
  failConversations?: boolean;
  /** Whether GitHub answers for the repository only with a token. */
  private?: boolean;
  /** Runs after GitHub answers with a pull request's diff. */
  onDiff?: (pull: GitHubState) => void;
  requests: string[];
};

const pullState = (number: number, overrides: Partial<GitHubState> = {}): GitHubState => ({
  number,
  title: `Pull ${number}`,
  body: 'Description.',
  state: 'open',
  draft: false,
  updatedAt: '2026-10-02T10:00:00Z',
  headSha: 'a'.repeat(40),
  checks: 'SUCCESS',
  reviews: [],
  comments: [],
  ...overrides,
});

const GraphQLRequest = Schema.Struct({ query: Schema.String });
const CommentRequest = Schema.Struct({ body: Schema.String });

const toDetail = (pull: GitHubState, comments: boolean) => ({
  number: pull.number,
  title: pull.title,
  body: pull.body ?? '',
  url: `https://github.com/dxos/dxos/pull/${pull.number}`,
  state: pull.state.toUpperCase(),
  isDraft: pull.draft,
  merged: pull.state === 'merged',
  author: { login: 'author' },
  createdAt: '2026-10-01T09:00:00Z',
  updatedAt: pull.updatedAt,
  baseRefName: 'main',
  headRefName: `branch-${pull.number}`,
  headRefOid: pull.headSha,
  additions: 1,
  deletions: 1,
  reviewDecision: null,
  statusCheckRollup: pull.checks && { state: pull.checks },
  closingIssuesReferences: { nodes: [] },
  latestOpinionatedReviews: {
    nodes: pull.reviews.map(({ login, state, at, commit, association = 'MEMBER' }) => ({
      state,
      submittedAt: at,
      authorAssociation: association,
      author: login === null ? null : { login, __typename: 'User' },
      commit: { oid: commit ?? pull.headSha },
      url: 'https://github.com/review',
    })),
  },
  ...(comments
    ? {
        comments: {
          pageInfo: { hasPreviousPage: pull.olderComments ?? false, startCursor: 'x' },
          nodes: pull.comments.map(({ login, body, at, association = 'MEMBER' }) => ({
            body,
            createdAt: at,
            authorAssociation: association,
            author: { login, __typename: 'User' },
            url: 'https://github.com/comment',
          })),
        },
      }
    : {}),
});

const fakeFetch =
  (server: FakeGitHub): typeof globalThis.fetch =>
  async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    server.requests.push(`${request.method} ${url.pathname}`);
    if (server.private && !request.headers.has('authorization')) {
      return new Response('Not Found', { status: 404 });
    }
    const base = `/repos/${server.owner}/${server.repo}`.toLowerCase();
    const path = url.pathname.toLowerCase();

    if (path === '/graphql') {
      if (server.graphqlErrors) {
        return Response.json({ data: null, errors: server.graphqlErrors });
      }
      const { query } = Schema.decodeUnknownSync(GraphQLRequest)(await request.json());
      if (server.failConversations && /\bcomments\(/.test(query)) {
        return Response.json({ data: null, errors: [{ type: 'INTERNAL', message: 'Timed out' }] });
      }
      const repository: Record<string, unknown> = {};
      for (const [, alias, number, selection] of query.matchAll(/(pr\d+): pullRequest\(number: (\d+)\) \{([^\n]*)/g)) {
        const pull = server.pulls.get(Number(number));
        repository[alias] = pull ? toDetail(pull, /\bcomments\(/.test(selection)) : null;
      }
      return Response.json({ data: { repository } });
    }
    if (path === base) {
      return Response.json({
        id: 1234,
        name: server.repo,
        full_name: `${server.owner}/${server.repo}`,
        owner: { id: 1, login: server.owner },
      });
    }
    if (path === `${base}/milestones`) {
      return Response.json([]);
    }
    if (path === `${base}/issues`) {
      const numbers = server.delta ?? [...server.pulls.keys()];
      return Response.json(
        numbers.flatMap((number) => {
          const pull = server.pulls.get(number);
          return pull
            ? [
                {
                  id: 9000 + number,
                  number,
                  title: pull.title,
                  body: pull.body,
                  state: pull.state === 'open' ? 'open' : 'closed',
                  updated_at: pull.updatedAt,
                  pull_request: {
                    url: 'https://api.github.com/',
                    merged_at: pull.state === 'merged' ? pull.updatedAt : null,
                  },
                },
              ]
            : [];
        }),
      );
    }
    if (request.method === 'POST' && /\/pulls\/\d+\/reviews$/.test(path)) {
      return new Response('Can not approve your own pull request', { status: 422 });
    }
    const commented = path.match(/\/issues\/(\d+)\/comments$/);
    if (request.method === 'POST' && commented) {
      const { body } = Schema.decodeUnknownSync(CommentRequest)(await request.json());
      const at = '2026-10-02T11:00:00Z';
      server.pulls.get(Number(commented[1]))?.comments.push({ login: 'author', body, at });
      return Response.json({
        id: 1,
        body,
        user: { id: 1, login: 'author', type: 'User' },
        created_at: at,
        author_association: 'MEMBER',
      });
    }
    if (path.endsWith('/check-runs')) {
      return Response.json({ total_count: 0, check_runs: [] });
    }
    const listed = path.match(/\/(?:issues|pulls)\/(\d+)\/(reviews|comments)$/);
    const listing = listed && server.pulls.get(Number(listed[1]));
    if (listing && server.failConversations) {
      return new Response(null, { status: 502 });
    }
    if (listing) {
      const authored = ({ login, association = 'MEMBER' }: { login: string | null; association?: string }) => ({
        user: login === null ? null : { id: 1, login, type: 'User' },
        author_association: association,
      });
      return Response.json(
        listed[2] === 'reviews'
          ? listing.reviews.map((review) => ({
              id: 1,
              state: review.state,
              submitted_at: review.at,
              commit_id: review.commit ?? listing.headSha,
              ...authored(review),
            }))
          : listing.comments.map((comment) => ({
              id: 1,
              body: comment.body,
              created_at: comment.at,
              updated_at: comment.editedAt ?? comment.at,
              ...authored(comment),
            })),
      );
    }
    const rest = path.match(/\/pulls\/(\d+)$/);
    const pull = rest && server.pulls.get(Number(rest[1]));
    if (pull && request.headers.get('accept')?.includes('diff')) {
      const diff = `diff of ${pull.headSha}`;
      server.onDiff?.(pull);
      return new Response(diff);
    }
    if (pull) {
      return Response.json({
        id: 9000 + pull.number,
        number: pull.number,
        title: pull.title,
        body: pull.body,
        state: pull.state === 'open' ? 'open' : 'closed',
        draft: pull.draft,
        merged: pull.state === 'merged',
        updated_at: pull.updatedAt,
        head: { ref: `branch-${pull.number}`, sha: pull.headSha },
        base: {
          ref: 'main',
          repo: {
            id: 1234,
            name: server.repo,
            full_name: `${server.owner}/${server.repo}`,
            owner: { id: 1, login: server.owner },
          },
        },
      });
    }
    return new Response('Not Found', { status: 404 });
  };

describe('stored pull requests follow GitHub', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const setup = async ({ connected = true, ...overrides }: Partial<FakeGitHub> & { connected?: boolean } = {}) => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([
      AccessToken.AccessToken,
      Connection.Connection,
      Cursor.Cursor,
      Milestone.Milestone,
      Organization.Organization,
      Person.Person,
      PullRequest.PullRequest,
      Repo.Repo,
      Task.Task,
      TaskSet.TaskSet,
      Trigger.Trigger,
    ]);
    const token = db.add(Obj.make(AccessToken.AccessToken, { source: GITHUB_SOURCE, token: 'tok' }));
    if (connected) {
      db.add(Obj.make(Connection.Connection, { connectorId: GITHUB_PROVIDER_ID, accessToken: Ref.make(token) }));
    }
    const github: FakeGitHub = { owner: 'dxos', repo: 'dxos', pulls: new Map(), requests: [], ...overrides };

    const services = Layer.mergeAll(
      Database.layer(db),
      Trace.testTraceService().pipe(Layer.provide(Layer.succeed(Trace.TraceSink, { write: () => {} }))),
      Layer.succeed(Operation.Service, {
        invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(operation.meta.key)),
        schedule: () => Effect.void,
        invokePromise: async () => ({ error: new Error('Operation.Service unused') }),
      }),
      Layer.succeed(Credential.CredentialsService, {
        queryCredentials: async () => [],
        getCredential: async () => {
          throw new Error('the token is stored on the object');
        },
      }),
    );
    const run = <T, E>(effect: Effect.Effect<T, E, TestServices>): Promise<T> =>
      effect.pipe(
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.Fetch, fakeFetch(github)),
        Effect.provide(services),
        EffectEx.runAndForwardErrors,
      );

    const store = (number: number, props: Partial<Obj.MakeProps<typeof PullRequest.PullRequest>> = {}) =>
      db.add(
        PullRequest.make({ owner: 'dxos', repo: 'dxos', number, title: `Pull ${number}`, state: 'open', ...props }),
      );
    const bind = (options?: Record<string, unknown>) => {
      const repo = db.add(
        Repo.make({ [Obj.Meta]: { keys: [{ source: GITHUB_SOURCE, id: '1234' }] }, owner: 'dxos', name: 'dxos' }),
      );
      const binding = db.add(
        Cursor.makeExternal({ source: Ref.make(token), target: Ref.make(repo), externalId: '1234', options }),
      );
      if (!Cursor.isExternal(binding)) {
        throw new Error('expected external-sync cursor');
      }
      return binding;
    };
    const refresh = () => run(refreshPullRequests.handler({}));
    /** What a page that shows the pull request reads of it. */
    const read = (pullRequest: PullRequest.PullRequest) =>
      run(getPullRequestStatus.handler({ pullRequest: Ref.make(pullRequest) }));
    const pullRequests = () => db.query(Filter.type(PullRequest.PullRequest)).run();
    return { db, github, run, store, bind, refresh, read, pullRequests };
  };

  test('a diff read while a commit was pushed is read again, so it is of the commit it names', async ({ expect }) => {
    const pushed = 'b'.repeat(40);
    const { github, store, run } = await setup({
      onDiff: (pull) => {
        pull.headSha = pushed;
      },
    });
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1));
    expect(await run(getPullRequestDiff.handler({ pullRequest: Ref.make(pullRequest) }))).toEqual({
      diff: `diff of ${pushed}`,
      commit: pushed,
    });
  });

  test('a closed pull request that is reopened is open again', async ({ expect }) => {
    const { github, store, refresh } = await setup();
    const pullRequest = store(1, { state: 'closed' });
    github.pulls.set(1, pullState(1));
    await refresh();
    expect(pullRequest.state).toBe('open');
  });

  test('the head commit and its checks follow a push', async ({ expect }) => {
    const { github, store, refresh } = await setup();
    const pullRequest = store(1, { headSha: 'b'.repeat(40), checks: 'failure' });
    github.pulls.set(1, pullState(1, { checks: 'PENDING' }));
    await refresh();
    expect(pullRequest).toMatchObject({ headSha: 'a'.repeat(40), checks: 'pending' });
  });

  test('a description emptied on GitHub is emptied here', async ({ expect }) => {
    const { github, store, refresh } = await setup();
    const pullRequest = store(1, { description: 'Old.' });
    github.pulls.set(1, pullState(1, { body: null }));
    await refresh();
    expect(pullRequest.description).toBeUndefined();
  });

  test('an answer older than what is stored is dropped', async ({ expect }) => {
    const { github, store, run } = await setup();
    const pullRequest = store(1, { state: 'merged', updatedAt: '2026-10-03T10:00:00Z' });
    github.pulls.set(1, pullState(1, { updatedAt: '2026-10-02T10:00:00Z' }));
    await run(refreshPullRequest(pullRequest, { token: 'tok', connected: true }));
    expect(pullRequest.state).toBe('merged');
  });

  test('a repository bound only for its files does not hide its pull requests from the refresh', async ({ expect }) => {
    const { store, bind, run } = await setup();
    store(1);
    Cursor.advance(bind({ stream: 'files' }));
    expect(await run(queryUnpolledPullRequests())).toHaveLength(1);
  });

  test('a refresh the reader asks for also reads what a sync covers', async ({ expect }) => {
    const { github, store, bind, refresh, run } = await setup();
    const pullRequest = store(1);
    Cursor.advance(bind());
    github.pulls.set(1, pullState(1, { state: 'merged' }));

    expect(await refresh()).toEqual({ checked: 0, updated: 0, failed: 0, skipped: 0 });
    expect(pullRequest.state).toBe('open');
    expect(await run(refreshPullRequests.handler({ all: true }))).toEqual({
      checked: 1,
      updated: 1,
      failed: 0,
      skipped: 0,
    });
    expect(pullRequest.state).toBe('merged');
  });

  describe('a refresh says how many pull requests its limits left out', () => {
    const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

    test('without a connection, open ones', async ({ expect }) => {
      const { github, store, run } = await setup({ connected: false });
      numbers(21).forEach((number) => {
        store(number);
        github.pulls.set(number, pullState(number));
      });
      expect(await run(refreshPullRequests.handler({ all: true }))).toMatchObject({
        checked: 20,
        failed: 0,
        skipped: 1,
      });
    });

    test('with one, closed ones, counting an object that shares the answer as read', async ({ expect }) => {
      const { github, store, run } = await setup();
      numbers(52).forEach((number) => {
        store(number, { state: 'closed' });
        github.pulls.set(number, pullState(number, { state: 'closed' }));
      });
      store(53);
      store(53);
      github.pulls.set(53, pullState(53));
      expect(await run(refreshPullRequests.handler({ all: true }))).toMatchObject({
        checked: 52,
        failed: 0,
        skipped: 2,
      });
    });
  });

  test('a binding that stopped polling does not hide its pull requests from the refresh', async ({ expect }) => {
    const { store, bind, run } = await setup();
    store(1);
    const binding = bind();
    Obj.update(binding, (binding) => {
      binding.lastTick = '2026-10-01T10:00:00Z';
      binding.lastError = 'Unauthorized';
    });
    expect(await run(queryUnpolledPullRequests())).toHaveLength(1);
  });

  test('a connection whose token object is gone does not stop the refresh', async ({ expect }) => {
    const { db, github, store, refresh } = await setup({ connected: false });
    const gone = db.add(Obj.make(AccessToken.AccessToken, { source: GITHUB_SOURCE, token: 'gone' }));
    db.add(Obj.make(Connection.Connection, { connectorId: GITHUB_PROVIDER_ID, accessToken: Ref.make(gone) }));
    db.remove(gone);
    await db.flush();
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1, { state: 'merged' }));
    await refresh();
    expect(pullRequest.state).toBe('merged');
  });

  test('a refresh asks GitHub once for a repository, however many pull requests it holds', async ({ expect }) => {
    const { github, store, refresh } = await setup();
    for (let number = 1; number <= 15; number++) {
      store(number);
      github.pulls.set(number, pullState(number));
    }
    await refresh();
    github.requests = [];
    await refresh();
    expect(github.requests).toEqual(['POST /graphql']);
  });

  test('sync adopts a pull request stored under another letter case', async ({ expect }) => {
    const { github, store, bind, run, pullRequests } = await setup();
    const stored = store(1, { owner: 'DXOS' });
    github.pulls.set(1, pullState(1, { state: 'merged' }));
    await run(syncRepoBinding(bind()));
    expect((await pullRequests()).map(({ id }) => id)).toEqual([stored.id]);
    expect(stored.state).toBe('merged');
  });

  test('sync updates every object a space holds for one pull request', async ({ expect }) => {
    const { github, store, bind, run } = await setup();
    const both = [store(1), store(1)];
    github.pulls.set(1, pullState(1, { state: 'merged' }));
    await run(syncRepoBinding(bind()));
    expect(both.map(({ state }) => state)).toEqual(['merged', 'merged']);
  });

  test('a rate-limited batch fails the poll and keeps its watermark', async ({ expect }) => {
    const { github, bind, run } = await setup({ graphqlErrors: [{ type: 'RATE_LIMITED', message: 'limited' }] });
    github.pulls.set(1, pullState(1));
    const binding = bind();
    await expect(run(syncRepoBinding(binding))).rejects.toThrow();
    expect(binding.max).toBeUndefined();
  });

  test('a pull request that closed outside the delta is closed by the hourly read', async ({ expect }) => {
    const { github, store, bind, run } = await setup({ delta: [] });
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1, { state: 'closed' }));
    await run(syncRepoBinding(bind()));
    expect(pullRequest.state).toBe('closed');
  });

  test('an approval comment reaches the stored pull request, and a push makes it outdated', async ({ expect }) => {
    const { github, store, refresh } = await setup();
    const pullRequest = store(1);
    const pull = pullState(1);
    github.pulls.set(1, pull);
    await refresh();
    expect(PullRequest.getApproval(pullRequest)).toBeUndefined();

    pull.comments.push({
      login: 'ada',
      body: approvalCommentBody(undefined, pull.headSha),
      at: '2026-10-02T11:00:00Z',
    });
    pull.updatedAt = '2026-10-02T11:00:00Z';
    await refresh();
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');

    pull.headSha = 'c'.repeat(40);
    pull.updatedAt = '2026-10-02T12:00:00Z';
    await refresh();
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('outdated');
  });

  test('sync reads approvals in the request it already makes', async ({ expect }) => {
    const { github, store, bind, run } = await setup();
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1, { reviews: [{ login: 'ada', state: 'APPROVED', at: '2026-10-02T09:30:00Z' }] }));
    await run(syncRepoBinding(bind()));
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');
    expect(github.requests.filter((request) => request.includes('graphql'))).toHaveLength(1);
  });

  test('a lookup answers for unstored pull requests without storing them', async ({ expect }) => {
    const { github, run, pullRequests } = await setup();
    github.pulls.set(1, pullState(1, { state: 'merged' }));
    const reference = { owner: 'DXOS', repo: 'dxos', number: 1 };
    const { pullRequests: found } = await run(getPullRequestStates.handler({ pullRequests: [reference] }));
    expect(found).toMatchObject([{ ...reference, state: 'merged' }]);
    expect(await pullRequests()).toHaveLength(0);
  });

  test('a read that cannot see approvals keeps the stored one', async ({ expect }) => {
    const { github, store, refresh, run } = await setup();
    const pullRequest = store(1);
    const pull = pullState(1, { reviews: [{ login: 'ada', state: 'APPROVED', at: '2026-10-02T09:30:00Z' }] });
    github.pulls.set(1, pull);
    await refresh();
    const anonymously = () => run(refreshPullRequest(pullRequest, { token: '', connected: true }));
    await anonymously();
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');

    pull.reviews = [{ login: 'ada', state: 'DISMISSED', at: '2026-10-02T09:30:00Z' }];
    pull.updatedAt = '2026-10-02T11:00:00Z';
    await anonymously();
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');
  });

  describe('an anonymous status read', () => {
    const at = '2026-10-02T10:00:00Z';
    const readReview = async (overrides: Partial<GitHubState>) => {
      const { github, store, run } = await setup({ connected: false });
      const pullRequest = store(1);
      github.pulls.set(1, pullState(1, overrides));
      return (await run(getPullRequestStatus.handler({ pullRequest: Ref.make(pullRequest) }))).review;
    };
    const named = { login: 'ada', body: approvalCommentBody(undefined, 'a'.repeat(40)), at };

    test('answers for reviews and comments', async ({ expect }) => {
      expect(await readReview({ comments: [named] })).toBe('approved');
      expect(await readReview({ reviews: [{ login: 'ada', state: 'APPROVED', at }] })).toBe('approved');
      expect(await readReview({ reviews: [{ login: 'ada', state: 'APPROVED', at, commit: 'b'.repeat(40) }] })).toBe(
        'outdated',
      );
      expect(await readReview({ reviews: [{ login: 'ada', state: 'CHANGES_REQUESTED', at }] })).toBe(
        'changes_requested',
      );
    });

    test('takes no approval from an edited comment, whose editor REST does not name', async ({ expect }) => {
      expect(await readReview({ comments: [{ ...named, editedAt: '2026-10-02T11:00:00Z' }] })).toBe('none');
    });
  });

  test('a status read over REST sends every request with the token that works', async ({ expect }) => {
    const { github, store, run } = await setup({
      private: true,
      graphqlErrors: [{ type: 'FORBIDDEN', message: 'Resource not accessible', path: ['repository'] }],
    });
    github.pulls.set(
      1,
      pullState(1, { reviews: [{ login: 'ada', state: 'CHANGES_REQUESTED', at: '2026-10-02T10:00:00Z' }] }),
    );
    const status = await run(getPullRequestStatus.handler({ pullRequest: Ref.make(store(1)) }));
    expect(status.review).toBe('changes_requested');
  });

  describe('an approval of the head commit', () => {
    const headSha = 'a'.repeat(40);
    const named = { login: 'ada', body: approvalCommentBody(undefined, headSha), at: '2026-10-02T09:30:00Z' };
    const readState = async (overrides: Partial<GitHubState>) => {
      const { github, store, read } = await setup();
      github.pulls.set(1, pullState(1, overrides));
      return (await read(store(1))).review;
    };

    test('by a comment, whether or not it names the commit', async ({ expect }) => {
      expect(await readState({ comments: [named] })).toBe('approved');
      expect(await readState({ comments: [{ ...named, body: approvalCommentBody() }] })).toBe('approved');
    });

    test('shows after it is sent from here, unless someone asks for changes', async ({ expect }) => {
      const send = async (overrides: Partial<GitHubState>, graphqlErrors?: unknown[]) => {
        const { github, run, store, read } = await setup();
        const pullRequest = store(1, { headSha });
        github.pulls.set(1, pullState(1, overrides));
        github.graphqlErrors = graphqlErrors;
        const { commented } = await run(
          submitApproval.handler({ pullRequest: Ref.make(pullRequest), commit: headSha }),
        );
        expect(commented).toBe(true);
        return (await read(pullRequest)).review;
      };
      const reviews = [{ login: 'bob', state: 'CHANGES_REQUESTED', at: '2026-10-02T09:15:00Z' }];
      expect(await send({})).toBe('approved');
      expect(await send({ reviews })).toBe('changes_requested');
      expect(await send({}, [{ type: 'FORBIDDEN', message: 'No access', path: ['repository'] }])).toBe('approved');
    });

    test('shows on the stored pull request as on the page', async ({ expect }) => {
      const { github, store, refresh, read } = await setup();
      const pullRequest = store(1);
      github.pulls.set(1, pullState(1, { comments: [named] }));
      await refresh();
      expect((await read(pullRequest)).review).toBe('approved');
      expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');
    });

    test('shows on a preview of the head it names, beside reviews read at a newer one', async ({ expect }) => {
      const { db, github, store, refresh, run } = await setup();
      const pullRequest = store(1);
      github.pulls.set(1, pullState(1, { headSha: 'b'.repeat(40), comments: [named] }));
      await refresh();
      expect(PullRequest.getApproval(pullRequest)?.state).toBe('outdated');
      const link = {
        owner: 'dxos',
        repo: 'dxos',
        kind: 'pull' as const,
        number: 1,
        url: 'https://github.com/dxos/dxos/pull/1',
      };
      const late = { id: 1, number: 1, title: 'One', state: 'open', head: { ref: 'one', sha: headSha } };
      const preview = await run(
        resolvePullRequestPreview(link, { ...late, updated_at: '2026-10-02T09:45:00Z' }, { db, canWrite: true }),
      );
      expect(preview.headSha).toBe(headSha);
      expect(PullRequest.getApproval(preview)?.state).toBe('approved');
    });
  });

  test('an approval comment that is deleted goes at the next read, though GitHub does not move the pull request', async ({
    expect,
  }) => {
    const { github, store, refresh, read } = await setup();
    const pullRequest = store(1);
    const body = approvalCommentBody(undefined, 'a'.repeat(40));
    const pull = pullState(1, { comments: [{ login: 'ada', body, at: '2026-10-02T09:30:00Z' }] });
    github.pulls.set(1, pull);
    await refresh();
    expect((await read(pullRequest)).review).toBe('approved');
    pull.comments = [];
    expect((await read(pullRequest)).review).toBe('none');
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');
  });

  test('the evidence for an approval is read in one request, however long the conversation', async ({ expect }) => {
    const { github, store, read } = await setup();
    const body = approvalCommentBody(undefined, 'a'.repeat(40));
    const comments = [{ login: 'ada', body, at: '2026-10-02T09:30:00Z' }];
    github.pulls.set(1, pullState(1, { comments, olderComments: true }));
    expect((await read(store(1))).review).toBe('approved');
    expect(github.requests.filter((request) => request.includes('graphql'))).toHaveLength(1);
  });

  describe('a conversation that cannot be read costs neither the state nor the checks', () => {
    const merged = { state: 'merged', headSha: 'c'.repeat(40), checks: 'FAILURE' } as const;

    test('of a refresh', async ({ expect }) => {
      const { github, store, refresh } = await setup();
      const pullRequest = store(1);
      github.pulls.set(1, pullState(1, { headSha: merged.headSha, checks: 'FAILURE' }));
      github.failConversations = true;
      expect(await refresh()).toMatchObject({ failed: 0 });
      expect(pullRequest).toMatchObject({ headSha: merged.headSha, checks: 'failure' });
      expect(pullRequest.reviews).toBeUndefined();
    });

    test('of a sync', async ({ expect }) => {
      const { github, store, bind, run } = await setup();
      const pullRequest = store(1);
      github.pulls.set(1, pullState(1, { headSha: merged.headSha, checks: 'FAILURE' }));
      github.failConversations = true;
      await run(syncRepoBinding(bind()));
      expect(pullRequest).toMatchObject({ headSha: merged.headSha, checks: 'failure' });
      expect(pullRequest.reviews).toBeUndefined();
    });

    test.for([true, false])('of a page (connected: %s)', async (connected, { expect }) => {
      const { github, store, read } = await setup({ connected });
      github.pulls.set(1, pullState(1, merged));
      github.failConversations = true;
      expect(await read(store(1))).toMatchObject({
        state: 'merged',
        commit: merged.headSha,
        ci: 'none',
        review: 'none',
        reviewed: false,
      });
    });
  });

  test('every stored object of a closed pull request gets the answer when the turn comes for one', async ({
    expect,
  }) => {
    const { github, store, run } = await setup();
    // One more than a refresh reads of the closed ones.
    const stored = Array.from({ length: 51 }, () => store(1, { state: 'closed' }));
    github.pulls.set(1, pullState(1));
    await run(refreshStoredPullRequests(stored, { token: 'tok', connected: true }));
    expect(new Set(stored.map(({ state }) => state))).toEqual(new Set(['open']));
  });

  test('a token GitHub rejects still leaves every closed pull request its turn', async ({ expect }) => {
    const graphqlErrors = [{ type: 'FORBIDDEN', message: 'SAML enforcement', path: ['repository'] }];
    const { github, store, run } = await setup({ graphqlErrors });
    const numbers = [
      ...Array.from({ length: 30 }, (_, index) => index),
      ...Array.from({ length: 100 }, (_, index) => 100 + index),
    ];
    const stored = numbers.map((number) => store(number, number < 100 ? {} : { state: 'closed' }));
    numbers.forEach((number) => github.pulls.set(number, pullState(number, number < 100 ? {} : { state: 'closed' })));
    for (let window = 0; window < 20; window++) {
      await run(refreshStoredPullRequests(stored, { token: 'tok', connected: true }, { window }));
    }
    const read = new Set(github.requests.filter((request) => /\/pulls\/\d+$/.test(request)));
    expect(read.size).toBe(stored.length);
  });

  test('reading unchanged reviews again writes nothing', async ({ expect }) => {
    const { github, run, store } = await setup();
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1, { reviews: [{ login: 'ada', state: 'APPROVED', at: '2026-10-02T09:30:00Z' }] }));
    const read = () => run(refreshPullRequest(pullRequest, { token: 'tok', connected: true }));
    expect(await read()).toContain('reviews');
    expect(await read()).toEqual([]);
  });

  test('a public pull request is read anonymously when GraphQL refuses the token', async ({ expect }) => {
    const graphqlErrors = [{ type: 'FORBIDDEN', message: 'SAML enforcement', path: ['repository'] }];
    const { github, store, refresh, run } = await setup({ graphqlErrors });
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1, { state: 'closed' }));
    expect(await refresh()).toMatchObject({ failed: 0 });
    expect(pullRequest.state).toBe('closed');
    github.pulls.set(1, pullState(1));
    await run(refreshPullRequest(pullRequest, { token: 'tok', connected: true }));
    expect(pullRequest.state).toBe('open');
  });

  test('a page sync updates every object a space holds for one pull request', async ({ expect }) => {
    const { github, run, store } = await setup();
    const both = [store(1), store(1)];
    github.pulls.set(1, pullState(1, { state: 'merged' }));
    await run(refreshPullRequest(both[0], { token: 'tok', connected: true }));
    expect(both.map(({ state }) => state)).toEqual(['merged', 'merged']);
  });

  test('checks that settle reach an object whose own had settled before', async ({ expect }) => {
    const { github, store, bind, run } = await setup();
    const both = [store(1), store(1)];
    github.pulls.set(1, pullState(1, { checks: 'PENDING' }));
    const binding = bind();
    await run(syncRepoBinding(binding));
    Obj.update(both[1], (pullRequest) => {
      pullRequest.checks = 'failure';
    });
    github.pulls.set(1, pullState(1, { checks: 'SUCCESS' }));
    github.delta = [];
    await run(syncRepoBinding(binding));
    expect(both.map(({ checks }) => checks)).toEqual(['success', 'success']);
  });

  test('without a connection every closed pull request gets its turn', async ({ expect }) => {
    const { store, run } = await setup({ connected: false });
    const stored = [
      ...Array.from({ length: 30 }, (_, number) => store(number)),
      ...Array.from({ length: 100 }, (_, number) => store(100 + number, { state: 'closed' })),
    ];
    const seen = new Set<string>();
    for (let window = 0; window < 20; window++) {
      const batch = selectFallback(stored, window);
      expect(batch).toHaveLength(20);
      batch.forEach(({ id }) => seen.add(id));
    }
    expect(seen.size).toBe(stored.length);
    expect(await run(queryUnpolledPullRequests())).toHaveLength(stored.length);
  });

  test('an import finds what is stored under another letter case or a new name', async ({ expect }) => {
    const { db, github, run, store } = await setup();
    const stored = store(1);
    const repo = db.add(Repo.make({ owner: 'dxos', name: 'dxos' }));
    github.pulls.set(1, pullState(1));
    for (const reference of ['DXOS/dxos#1', 'renamed/dxos#1']) {
      const result = await run(importPullRequest.handler({ reference }));
      expect(result.imported).toBe(false);
      expect(result.pullRequest.target?.id).toBe(stored.id);
      expect(result.repo?.target?.id).toBe(repo.id);
    }
  });

  test('approving in Composer shows at the next read, for the commit the approver saw', async ({ expect }) => {
    const { github, run, store, read } = await setup();
    const seen = 'a'.repeat(40);
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1));
    await run(refreshPullRequest(pullRequest, { token: 'tok', connected: true }));
    const { commented } = await run(submitApproval.handler({ pullRequest: Ref.make(pullRequest), commit: seen }));
    expect(commented).toBe(true);
    expect((await read(pullRequest)).review).toBe('approved');
    // What GitHub now holds reads back the same way.
    expect(github.pulls.get(1)?.comments.map(({ body }) => body)).toEqual([approvalCommentBody(undefined, seen)]);
  });
});
