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
import { GITHUB_PROVIDER_ID, GITHUB_SOURCE } from '../constants.ts';
import getPullRequestStates from './get-pull-request-states.ts';
import getPullRequestStatus from './get-pull-request-status.ts';
import importPullRequest from './import-pull-request.ts';
import refreshPullRequests from './refresh-pull-requests.ts';
import { queryUnpolledPullRequests, refreshPullRequest, selectFallback } from './refresh.ts';
import submitApproval from './submit-pull-request-approval.ts';
import { syncRepoBinding } from './sync.ts';

//
// A fake api.github.com holding one set of pull requests, served over REST and GraphQL alike.
//

type Verdict = { login: string; state: string; at: string; commit?: string; association?: string };
type Comment = { login: string; body: string; at: string; association?: string; editedAt?: string };

type GitHubState = {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed' | 'merged';
  draft: boolean;
  updatedAt: string;
  headSha: string;
  pushedAt: string;
  checks: 'SUCCESS' | 'FAILURE' | 'PENDING' | null;
  reviews: Verdict[];
  comments: Comment[];
  checkRuns?: Record<string, unknown>[];
  events?: { event: string; created_at: string }[];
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
  pushedAt: '2026-10-02T09:00:00Z',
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
    pageInfo: { hasNextPage: false },
    nodes: pull.reviews.map(({ login, state, at, commit, association = 'MEMBER' }) => ({
      state,
      submittedAt: at,
      authorAssociation: association,
      author: { login, __typename: 'User' },
      commit: { oid: commit ?? pull.headSha },
      url: 'https://github.com/review',
    })),
  },
  ...(comments
    ? {
        commits: {
          nodes: [
            {
              commit: {
                oid: pull.headSha,
                committedDate: pull.pushedAt,
                checkSuites: {
                  nodes: [{ createdAt: pull.pushedAt, branch: { name: `branch-${pull.number}` } }],
                },
              },
            },
          ],
        },
        forcePushes: { nodes: [] },
        baseChanges: { nodes: [] },
        comments: {
          pageInfo: { hasPreviousPage: false, startCursor: null },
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
    const base = `/repos/${server.owner}/${server.repo}`.toLowerCase();
    const path = url.pathname.toLowerCase();

    if (path === '/graphql') {
      if (server.graphqlErrors) {
        return Response.json({ data: null, errors: server.graphqlErrors });
      }
      const { query } = Schema.decodeUnknownSync(GraphQLRequest)(await request.json());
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
    const checked = path.match(/\/commits\/(\w+)\/check-runs$/);
    if (checked) {
      const runs = [...server.pulls.values()].find(({ headSha }) => headSha === checked[1])?.checkRuns ?? [];
      return Response.json({ total_count: runs.length, check_runs: runs });
    }
    const listed = path.match(/\/(?:issues|pulls)\/(\d+)\/(reviews|comments|events)$/);
    const listing = listed && server.pulls.get(Number(listed[1]));
    if (listing) {
      const authored = ({ login, association = 'MEMBER' }: { login: string; association?: string }) => ({
        user: { id: 1, login, type: 'User' },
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
          : listed[2] === 'comments'
            ? listing.comments.map((comment) => ({
                id: 1,
                body: comment.body,
                created_at: comment.at,
                updated_at: comment.editedAt ?? comment.at,
                ...authored(comment),
              }))
            : (listing.events ?? []),
      );
    }
    const rest = path.match(/\/pulls\/(\d+)$/);
    const pull = rest && server.pulls.get(Number(rest[1]));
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
    const pullRequests = () => db.query(Filter.type(PullRequest.PullRequest)).run();
    return { db, github, run, store, bind, refresh, pullRequests };
  };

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

    pull.comments.push({ login: 'ada', body: approvalCommentBody(), at: '2026-10-02T11:00:00Z' });
    pull.updatedAt = '2026-10-02T11:00:00Z';
    await refresh();
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');

    pull.headSha = 'c'.repeat(40);
    pull.pushedAt = pull.updatedAt = '2026-10-02T12:00:00Z';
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

  test('a read that cannot see approvals drops the stored ones once GitHub has moved on', async ({ expect }) => {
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
    expect(PullRequest.getApproval(pullRequest)).toBeUndefined();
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

    test('counts an approval of the head commit', async ({ expect }) => {
      expect(await readReview({ comments: [named] })).toBe('approved');
      expect(await readReview({ reviews: [{ login: 'ada', state: 'APPROVED', at }] })).toBe('approved');
    });

    test('leaves a comment that names no commit unconfirmed, whatever its checks say', async ({ expect }) => {
      const checkRuns = [
        { name: 'check', status: 'completed', conclusion: 'success', started_at: '2026-10-02T09:00:00Z' },
      ];
      expect(await readReview({ comments: [{ ...named, body: approvalCommentBody() }], checkRuns })).toBe(
        'unconfirmed',
      );
    });

    test('takes no approval from an edited comment, whose editor REST does not name', async ({ expect }) => {
      expect(await readReview({ comments: [{ ...named, editedAt: '2026-10-02T11:00:00Z' }] })).toBe('none');
    });

    test('does not say approved after the base branch changed', async ({ expect }) => {
      const events = [{ event: 'base_ref_changed', created_at: '2026-10-02T11:00:00Z' }];
      expect(await readReview({ comments: [named], events })).toBe('unconfirmed');
    });

    test("does not say approved when a request for changes may be a hidden member's", async ({ expect }) => {
      const reviews = [{ login: 'bob', state: 'CHANGES_REQUESTED', at, association: 'CONTRIBUTOR' }];
      expect(await readReview({ comments: [named], reviews })).toBe('unconfirmed');
    });
  });

  test('an approval made here reaches every stored object, and an answer from before it does not undo it', async ({
    expect,
  }) => {
    const { github, run, store } = await setup();
    const headSha = 'a'.repeat(40);
    const both = [store(1, { headSha }), store(1, { headSha })];
    const before = pullState(1);
    github.pulls.set(1, before);
    await run(refreshPullRequest(both[0], { token: 'tok', connected: true }));
    await run(submitApproval.handler({ pullRequest: Ref.make(both[0]), commit: headSha }));
    const states = () => both.map((pullRequest) => PullRequest.getApproval(pullRequest)?.state);
    expect(states()).toEqual(['approved', 'approved']);

    // The answer of a refresh that GitHub served before it accepted the approval.
    before.comments = [];
    await run(refreshPullRequest(both[0], { token: 'tok', connected: true }));
    expect(states()).toEqual(['approved', 'approved']);
    // Nor does the approval hide what that answer says of others.
    before.reviews = [{ login: 'ada', state: 'CHANGES_REQUESTED', at: '2026-10-02T09:30:00Z' }];
    await run(refreshPullRequest(both[0], { token: 'tok', connected: true }));
    expect(states()).toEqual(['changes_requested', 'changes_requested']);
    before.reviews = [];
    before.updatedAt = '2026-10-02T12:00:00Z';
    await run(refreshPullRequest(both[0], { token: 'tok', connected: true }));
    expect(states()).toEqual([undefined, undefined]);
  });

  test('reading unchanged verdicts again writes nothing', async ({ expect }) => {
    const { github, run, store } = await setup();
    const pullRequest = store(1);
    github.pulls.set(1, pullState(1, { reviews: [{ login: 'ada', state: 'APPROVED', at: '2026-10-02T09:30:00Z' }] }));
    const read = () => run(refreshPullRequest(pullRequest, { token: 'tok', connected: true }));
    expect(await read()).toContain('verdicts');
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

  test('approving in Composer shows at once, for the commit the approver saw', async ({ expect }) => {
    const { github, run, store } = await setup();
    const seen = 'a'.repeat(40);
    const pullRequest = store(1, { headSha: seen });
    github.pulls.set(1, pullState(1));
    const { commented } = await run(submitApproval.handler({ pullRequest: Ref.make(pullRequest), commit: seen }));
    expect(commented).toBe(true);
    expect(PullRequest.getApproval(pullRequest)?.state).toBe('approved');
    // What GitHub now holds reads back the same way.
    expect(github.pulls.get(1)?.comments.map(({ body }) => body)).toEqual([approvalCommentBody(undefined, seen)]);
  });
});
