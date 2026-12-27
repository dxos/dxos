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
import refreshPullRequests from './refresh-pull-requests.ts';
import { queryUnpolledPullRequests, refreshPullRequest } from './refresh.ts';
import submitApproval from './submit-pull-request-approval.ts';
import { syncRepoBinding } from './sync.ts';

//
// A fake api.github.com holding one set of pull requests, served over REST and GraphQL alike.
//

type Verdict = { login: string; state: string; at: string; commit?: string; association?: string };
type Comment = { login: string; body: string; at: string; association?: string };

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
    nodes: pull.reviews.map(({ login, state, at, commit, association = 'MEMBER' }) => ({
      state,
      submittedAt: at,
      authorAssociation: association,
      author: { login },
      commit: { oid: commit ?? pull.headSha },
      url: 'https://github.com/review',
    })),
  },
  commits: {
    nodes: [{ commit: { committedDate: pull.pushedAt, checkSuites: { nodes: [{ createdAt: pull.pushedAt }] } } }],
  },
  ...(comments
    ? {
        comments: {
          pageInfo: { hasPreviousPage: false, startCursor: null },
          nodes: pull.comments.map(({ login, body, at, association = 'MEMBER' }) => ({
            body,
            createdAt: at,
            authorAssociation: association,
            author: { login },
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
        user: { id: 1, login: 'author' },
        created_at: at,
        author_association: 'MEMBER',
      });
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
