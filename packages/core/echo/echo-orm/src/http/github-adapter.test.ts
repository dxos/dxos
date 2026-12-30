//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as TestClock from 'effect/testing/TestClock';

import { Filter, Order, Query } from '@dxos/echo';
import { Person } from '@dxos/types';

import * as Row from '../Row.ts';
import type * as SourceAdapter from '../SourceAdapter.ts';
import {
  Change,
  GITHUB_API,
  type GitHubServiceOptions,
  type GitHubSize,
  Repository,
  Ticket,
  gitHubMount,
  makeGitHubService,
} from '../testing/index.ts';
import { profile } from './github.ts';
import * as HttpAdapter from './HttpAdapter.ts';

const size: GitHubSize = { orgs: 4, users: 12, repositories: 60, issues: 400 };

type Options = Partial<Omit<SourceAdapter.SourceQuery, 'query'>>;

const setup = (
  rows: Partial<GitHubSize> = {},
  serviceOptions: GitHubServiceOptions = {},
  options: Partial<HttpAdapter.HttpAdapterOptions> = {},
) => {
  const service = makeGitHubService({ ...size, ...rows }, serviceOptions);
  const adapter = HttpAdapter.make({ baseUrl: GITHUB_API, profile, fetch: service.fetch, ...options });
  const ask = (query: Query.Any, options: Options = {}) =>
    adapter.query({ mount: gitHubMount, limit: 500, resolveId: () => undefined, ...options, query: query.ast });
  /** Reads page after page, each after the last position of the one before as a cursor carries it. */
  const walk = (query: Query.Any, options: Options & { limit: number }) =>
    Effect.gen(function* () {
      const pages: SourceAdapter.SourceAnswer[] = [];
      let after = options.after;
      for (let page = 0; page < 200; page++) {
        const answer = yield* ask(query, { ...options, after });
        const last = answer.positions.at(-1);
        if (!last) {
          return { pages, end: answer };
        }
        pages.push(answer);
        after = JSON.parse(JSON.stringify(last));
      }
      return yield* Effect.die(new Error('The walk did not end'));
    });
  return { service, adapter, ask, walk };
};

const keysOf = (...answers: SourceAdapter.SourceAnswer[]): string[] =>
  answers.flatMap(({ mapping, rows }) => rows.map((row) => String(Row.keyOf(mapping, row)[0])));

const qOf = (request: string): string | null => new URL(request, GITHUB_API).searchParams.get('q');

const pathOf = (request: string): string => new URL(request, GITHUB_API).pathname;

describe('github through the http adapter', () => {
  it.effect('a filter is one search, with inclusive bounds, and counts the matches', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const query = Query.select(
        Filter.type(Repository, { language: 'Rust', stars: Filter.gte(100), archived: false }),
      );
      const answer = yield* ask(query);
      expect(service.requests).toHaveLength(1);
      expect(pathOf(service.requests[0])).toBe('/search/repositories');
      expect(qOf(service.requests[0])).toBe('fork:true language:Rust stars:>=100 archived:false');
      expect(answer.rows.length).toBeGreaterThan(0);
      for (const object of answer.objects) {
        expect(object).toMatchObject({ language: 'Rust', archived: false });
        expect(Number(object.stars)).toBeGreaterThanOrEqual(100);
      }
      expect(answer.state).toMatchObject({ state: 'ok', truncated: false });
      // The service counts the matches where no row is compared again here.
      const counted = yield* ask(Query.select(Filter.type(Repository, { stars: Filter.gte(100) })).limit(5));
      expect(counted.rows).toHaveLength(5);
      expect(counted.total).toBeGreaterThan(5);
    }),
  );

  it.effect('a filter that differs in case alone finds nothing, as ECHO compares exactly', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const answer = yield* ask(Query.select(Filter.type(Repository, { language: 'rust' })));
      expect(answer.rows).toEqual([]);
    }),
  );

  it.effect('a text is searched for as whole words in the field the mount names', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const answer = yield* ask(Query.select(Filter.and(Filter.type(Ticket), Filter.text('graph'))));
      expect(qOf(service.requests[0])).toBe('graph in:title is:issue');
      expect(answer.rows.length).toBeGreaterThan(0);
      for (const object of answer.objects) {
        expect(String(object.title)).toContain('graph');
      }
      // A part of a word finds nothing.
      const part = yield* ask(Query.select(Filter.and(Filter.type(Ticket), Filter.text('grap'))));
      expect(part.rows).toEqual([]);
    }),
  );

  it.effect('an order is the sort of the service', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const query = Query.select(Filter.type(Repository, { language: 'Go' })).orderBy(Order.property('stars', 'desc'));
      const answer = yield* ask(query);
      const params = new URL(service.requests[0], GITHUB_API).searchParams;
      expect([params.get('sort'), params.get('order')]).toEqual(['stars', 'desc']);
      const stars = answer.objects.map((object) => Number(object.stars));
      expect(stars).toEqual([...stars].sort((left, right) => right - left));
      expect(answer.state.sourceOrder).toBe(false);
    }),
  );

  it.effect('pages follow the Link header, and a walk reads every row once', ({ expect }) =>
    Effect.gen(function* () {
      const { service, walk } = setup();
      const query = Query.select(Filter.type(Ticket, { state: 'closed' }));
      const { pages, end } = yield* walk(query, { limit: 30 });
      const keys = keysOf(...pages);
      // A third of the 400 are closed, and a quarter of those are pull requests.
      expect(keys).toHaveLength(100);
      expect(new Set(keys).size).toBe(100);
      expect(end.state.truncated).toBe(false);
      expect(pages.every(({ state }) => !state.truncated)).toBe(true);
      expect(service.requests.every((request) => pathOf(request) === '/search/issues')).toBe(true);
    }),
  );

  it.effect('a search of more than 1,000 results is cut, and never complete', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask, walk } = setup({ issues: 4_000 });
      const query = Query.select(Filter.type(Ticket, { state: 'open' }));
      const { pages, end } = yield* walk(query, { limit: 400 });
      const keys = keysOf(...pages);
      expect(keys).toHaveLength(1_000);
      expect(new Set(keys).size).toBe(1_000);
      const last = pages.at(-1);
      expect(last?.state.truncated).toBe(true);
      expect(last?.total).toBeUndefined();
      expect(end.state.truncated).toBe(true);
      expect(end.total).toBeUndefined();
      // No page past the cap is asked for.
      expect(service.requests.every((request) => !request.includes('page=11'))).toBe(true);

      const sent = service.requests.length;
      const skipped = yield* ask(query.skip(1_200));
      expect(skipped.rows).toEqual([]);
      expect(skipped.state.truncated).toBe(true);
      expect(service.requests).toHaveLength(sent);
    }),
  );

  it.effect('a search that timed out is cut', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      service.setIncomplete(true);
      const answer = yield* ask(Query.select(Filter.type(Repository, { language: 'Go' })));
      expect(answer.rows.length).toBeGreaterThan(0);
      expect(answer.state.truncated).toBe(true);
      expect(answer.total).toBeUndefined();
    }),
  );

  it.effect('a query with no filter lists the records of the account, as a part of them all', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const repositories = yield* ask(Query.select(Filter.type(Repository)));
      expect(pathOf(service.requests[0])).toBe('/user/repos');
      expect(repositories.rows).toHaveLength(20);
      expect(repositories.state.truncated).toBe(true);
      const people = yield* ask(Query.select(Filter.type(Person.Person)));
      expect(people.objects.map(({ nickname }) => nickname)).toEqual([
        'user-1',
        'user-2',
        'user-3',
        'user-4',
        'user-5',
      ]);
      expect(people.state.truncated).toBe(true);
    }),
  );

  it.effect('a bound up to a day with no time is not sent, since GitHub reads it as the whole day', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const since = (createdAt: Filter.Any) => Query.select(Filter.type(Ticket, { state: 'open', createdAt }));
      // The query is not sent at all, and its answer says it is not whole.
      const unsent = yield* ask(since(Filter.lte('2020-01-03')));
      expect(service.requests).toEqual([]);
      expect(unsent.state.truncated).toBe(true);
      yield* ask(since(Filter.gte('2020-01-03')));
      yield* ask(since(Filter.lte('2020-01-03T00:00:00Z')));
      expect([...new Set(service.requests.map(qOf))]).toEqual([
        'is:issue state:open created:>=2020-01-03',
        'is:issue state:open created:<=2020-01-03T00:00:00Z',
      ]);
    }),
  );

  it.effect('a search by key that timed out is cut, and its missing rows are not said to be absent', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      service.setIncomplete(true);
      const query = Query.select(Filter.type(Repository, { language: 'no-such-language' }));
      const answer = yield* ask(query, { constrain: { keys: [['org-0/graph-0']] } });
      expect(service.requests.map(pathOf)).toEqual(['/search/repositories']);
      expect(answer.rows).toEqual([]);
      expect(answer.state.truncated).toBe(true);
    }),
  );

  it.effect(
    'the repositories of one account are a search, which finds the private ones the token reads',
    ({ expect }) =>
      Effect.gen(function* () {
        const { service, ask } = setup();
        const answer = yield* ask(Query.select(Filter.type(Repository, { owner: 'org-1' })));
        expect(service.requests.map(pathOf)).toEqual(['/search/repositories']);
        expect(qOf(service.requests[0])).toBe('fork:true user:org-1');
        expect(answer.rows).toHaveLength(10);
        expect(answer.state.truncated).toBe(false);
        const gone = yield* ask(Query.select(Filter.type(Repository, { owner: 'nobody' })));
        expect(gone.rows).toEqual([]);
        expect(gone.state.state).toBe('ok');
      }),
  );

  it.effect('a refusal for rate gives no rows and says so', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup({}, { searchLimit: 1 });
      const query = Query.select(Filter.type(Repository, { language: 'Go' }));
      expect((yield* ask(query)).state.state).toBe('ok');
      const limited = yield* ask(query);
      expect(limited.rows).toEqual([]);
      expect(limited.state.state).toBe('limited');
      expect(limited.total).toBeUndefined();
    }),
  );

  it.effect('a row is read by its key at its own address, with the fields a list leaves out', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const repositories = Query.select(Filter.type(Repository));
      const found = yield* ask(repositories, { constrain: { keys: [['org-0/graph-0'], ['org-0/nosuch']] } });
      expect(service.requests).toEqual(['/repos/org-0/graph-0', '/repos/org-0/nosuch']);
      expect(keysOf(found)).toEqual(['org-0/graph-0']);

      const pulls = Query.select(Filter.type(Change));
      const [listed] = (yield* ask(Query.select(Filter.type(Change, { state: 'open' })).limit(1))).objects;
      expect(listed).not.toHaveProperty('additions');
      const key = `${listed.owner}/${listed.repo}/issues/${listed.number}`;
      const [whole] = (yield* ask(pulls, { constrain: { keys: [[key]] }, detail: true })).objects;
      expect(service.requests.at(-1)).toBe(`/repos/${listed.owner}/${listed.repo}/pulls/${listed.number}`);
      expect(whole).toMatchObject({ id: listed.id, baseBranch: 'main', body: listed.body });
      expect(whole.additions).toBe(Number(listed.number) * 10);
      // The key of a pull request names no issue.
      expect((yield* ask(Query.select(Filter.type(Ticket)), { constrain: { keys: [[key]] } })).rows).toEqual([]);
    }),
  );

  it.effect('the issues of a repository are found through their ref to it', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const answer = yield* ask(Query.select(Filter.type(Ticket)), {
        constrain: { field: 'repository', keys: [['org-0/graph-0']] },
      });
      expect(qOf(service.requests[0])).toBe('is:issue repo:org-0/graph-0');
      expect(answer.rows.length).toBeGreaterThan(0);
      for (const object of answer.objects) {
        expect(object).toMatchObject({ owner: 'org-0', repo: 'graph-0' });
      }
      expect(answer.state.truncated).toBe(false);
    }),
  );

  it.effect(
    'the issues of several repositories are one search, as GitHub joins a repeated scope by "or"',
    ({ expect }) =>
      Effect.gen(function* () {
        const { service, ask } = setup();
        const answer = yield* ask(Query.select(Filter.type(Ticket)), {
          constrain: { field: 'repository', keys: [['org-0/graph-0'], ['org-0/server-4']] },
        });
        expect(service.requests).toHaveLength(1);
        expect(qOf(service.requests[0])).toBe('is:issue repo:org-0/graph-0 repo:org-0/server-4');
        const repos = new Set(answer.objects.map((object) => Reflect.get(object, 'repo')));
        expect(repos).toEqual(new Set(['graph-0', 'server-4']));
      }),
  );

  it.effect('a row a search just gave is not asked for again by its key, for a while', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const pulls = Query.select(Filter.type(Change));
      const [listed] = (yield* ask(Query.select(Filter.type(Change, { state: 'open' })), { limit: 5 })).objects;
      const key = `${listed.owner}/${listed.repo}/issues/${listed.number}`;
      const byKey = { constrain: { keys: [[key]] } };
      expect(service.requests).toHaveLength(1);

      const [again] = (yield* ask(pulls, byKey)).objects;
      expect(again).toMatchObject({ id: listed.id, number: listed.number });
      expect(service.requests).toHaveLength(1);

      // The fields a search leaves out are read from the record itself.
      const [whole] = (yield* ask(pulls, { ...byKey, detail: true })).objects;
      expect(whole.additions).toBeDefined();
      expect(service.requests).toHaveLength(2);

      // A read that the kept record answered does not renew it.
      yield* TestClock.adjust('20 seconds');
      yield* ask(pulls, byKey);
      expect(service.requests).toHaveLength(2);
      yield* TestClock.adjust('11 seconds');
      yield* ask(pulls, byKey);
      expect(service.requests).toHaveLength(3);
    }),
  );

  it.effect('with no time to keep a record, each read by key is a request', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup({}, {}, { recordTtl: 0 });
      const [listed] = (yield* ask(Query.select(Filter.type(Repository, { language: 'Go' })), { limit: 1 })).objects;
      const key = `${listed.owner}/${listed.name}`;
      yield* ask(Query.select(Filter.type(Repository)), { constrain: { keys: [[key]] } });
      expect(service.requests).toHaveLength(2);
      expect(service.requests.at(-1)).toBe(`/repos/${key}`);
    }),
  );

  it.effect('the token is sent in a header, and is in no address and no error', ({ expect }) =>
    Effect.gen(function* () {
      const key = 'not-a-real-token';
      const { service, ask } = setup({}, { token: key }, { key });
      const query = Query.select(Filter.type(Repository, { language: 'Go' }));
      expect((yield* ask(query)).rows.length).toBeGreaterThan(0);
      expect(service.authorizations).toEqual([`Bearer ${key}`]);
      expect(service.requests.join(' ')).not.toContain(key);

      const refused = setup({}, { token: 'another' }, { key });
      const error = yield* Effect.flip(refused.ask(query));
      expect(error.message).toContain('401');
      expect(JSON.stringify(error)).not.toContain(key);
    }),
  );
});
