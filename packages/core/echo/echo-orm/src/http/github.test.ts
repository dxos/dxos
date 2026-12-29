//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import { test } from 'vitest';

import { GITHUB_API, makeGitHubService } from '../testing/index.ts';
import { profile } from './github.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

const plan = (props: Partial<ServiceProfile.HttpPlan> = {}): ServiceProfile.HttpPlan => ({
  collection: 'repositories',
  select: [],
  filters: [],
  order: [],
  page: { kind: 'first' },
  pageSize: 50,
  ...props,
});

const build = (props: Partial<ServiceProfile.HttpPlan> = {}, key?: string) =>
  profile.request(GITHUB_API, plan(props), key);

const requestOf = (props: Partial<ServiceProfile.HttpPlan> = {}, key?: string): Request =>
  Result.getOrThrow(build(props, key));

/** The path and the decoded query of the request for a plan. */
const spelled = (props: Partial<ServiceProfile.HttpPlan> = {}): string => {
  const { pathname, searchParams } = new URL(requestOf(props).url);
  return `${pathname}?${[...searchParams].map(([name, value]) => `${name}=${value}`).join('&')}`;
};

const filter = (
  param: string,
  op: ServiceProfile.HttpFilter['op'],
  ...values: ServiceProfile.Scalar[]
): ServiceProfile.HttpFilter => ({ param, op, values });

const refused = (props: Partial<ServiceProfile.HttpPlan>): boolean => Result.isFailure(build(props));

const size = { orgs: 4, users: 12, repositories: 60, issues: 400 };

describe('github profile', () => {
  test('states the limits of the service', ({ expect }) => {
    expect(profile.maxPageSize).toBe(100);
    expect(profile.maxKeys).toBe(1);
    expect(profile.maxOffset).toBe(1_000);
    expect(profile.inclusiveBounds).toBe(true);
  });

  test('a plan with no filter lists the records of the account', ({ expect }) => {
    expect(spelled()).toBe('/user/repos?per_page=50&page=1');
    expect(spelled({ collection: 'orgs' })).toBe('/user/orgs?per_page=50&page=1');
    expect(spelled({ collection: 'users' })).toBe('/user/following?per_page=50&page=1');
    expect(spelled({ collection: 'issues' })).toBe('/search/issues?q=is:issue involves:@me&per_page=50&page=1');
    expect(spelled({ collection: 'pulls' })).toBe('/search/issues?q=is:pr involves:@me&per_page=50&page=1');
  });

  test('a filter is a search, the repositories of one account among them, so the private ones are found', ({
    expect,
  }) => {
    expect(spelled({ filters: [filter('user', 'eq', 'dxos')] })).toBe(
      '/search/repositories?q=fork:true user:dxos&per_page=50&page=1',
    );
    expect(spelled({ filters: [filter('user', 'eq', 'dxos')], order: [{ param: 'updated', direction: 'asc' }] })).toBe(
      '/search/repositories?q=fork:true user:dxos&sort=updated&order=asc&per_page=50&page=1',
    );
    expect(spelled({ filters: [filter('user', 'eq', 'dxos')], order: [{ param: 'stars', direction: 'desc' }] })).toBe(
      '/search/repositories?q=fork:true user:dxos&sort=stars&order=desc&per_page=50&page=1',
    );
    expect(spelled({ filters: [filter('user', 'eq', 'dxos'), filter('language', 'eq', 'Rust')] })).toBe(
      '/search/repositories?q=fork:true user:dxos language:Rust&per_page=50&page=1',
    );
    expect(spelled({ order: [{ param: 'stars', direction: 'desc' }] })).toBe(
      '/search/repositories?q=fork:true&sort=stars&order=desc&per_page=50&page=1',
    );
  });

  test('spells qualifiers: equality, exclusion, bounds and quotes', ({ expect }) => {
    const q = (...filters: ServiceProfile.HttpFilter[]) => new URL(requestOf({ filters }).url).searchParams.get('q');
    expect(q(filter('language', 'eq', 'C++'))).toBe('fork:true language:C++');
    expect(q(filter('language', 'in', 'Go'))).toBe('fork:true language:Go');
    expect(q(filter('language', 'neq', 'Go'))).toBe('fork:true -language:Go');
    expect(q(filter('language', 'eq', 'Jupyter Notebook'))).toBe('fork:true language:"Jupyter Notebook"');
    expect(q(filter('stars', 'gt', 100))).toBe('fork:true stars:>100');
    expect(q(filter('stars', 'gte', 100), filter('stars', 'lte', 200))).toBe('fork:true stars:>=100 stars:<=200');
    expect(q(filter('stars', 'lt', 5))).toBe('fork:true stars:<5');
    expect(q(filter('created', 'gte', '2024-01-01'))).toBe('fork:true created:>=2024-01-01');
    expect(q(filter('archived', 'eq', false))).toBe('fork:true archived:false');
    expect(q(filter('key', 'in', 'dxos/dxos'))).toBe('fork:true repo:dxos/dxos');
  });

  test('a scope of several values is one search, and any other filter is a search for each value', ({ expect }) => {
    const q = (...filters: ServiceProfile.HttpFilter[]) => new URL(requestOf({ filters }).url).searchParams.get('q');
    expect(q(filter('user', 'in', 'dxos', 'effect-ts'))).toBe('fork:true user:dxos user:effect-ts');
    expect(profile.maxValues?.('repositories', 'user')).toBeGreaterThan(1);
    expect(profile.maxValues?.('issues', 'repo')).toBeGreaterThan(1);
    expect(profile.maxValues?.('repositories', 'language')).toBeUndefined();
    // GitHub reads an excluded scope as each one excluded, which is not what `neq` of a list means here.
    expect(refused({ filters: [filter('user', 'neq', 'dxos', 'effect-ts')] })).toBe(true);
  });

  test('spells a text search with the field it is looked for in', ({ expect }) => {
    const q = (collection: string, ...filters: ServiceProfile.HttpFilter[]) =>
      new URL(requestOf({ collection, filters }).url).searchParams.get('q');
    expect(q('repositories', filter('name', 'search', 'graph editor'))).toBe('graph editor in:name fork:true');
    expect(q('issues', filter('title', 'search', 'is:pr NOT a-b'), filter('state', 'eq', 'open'))).toBe(
      '"is:pr" "NOT" "a-b" in:title is:issue state:open',
    );
    expect(q('users', filter('login', 'search', 'say "hi"'))).toBe('say hi in:login type:user');
  });

  test('refuses what the service cannot spell', ({ expect }) => {
    for (const filters of [
      [filter('language', 'in', 'Go', 'Rust')],
      [filter('language', 'eq', 'a"b')],
      [filter('language', 'eq', '')],
      [filter('language', 'gt', 'Go')],
      [filter('stars', 'eq', '5')],
      [filter('stars', 'gt', Number.NaN)],
      [filter('created', 'gt', 'yesterday')],
      [filter('archived', 'eq', 'yes')],
      [filter('nosuch', 'eq', 'x')],
      [filter('name', 'prefix', 'gra')],
      [filter('name', 'search', '"')],
    ]) {
      expect(refused({ filters }), JSON.stringify(filters)).toBe(true);
    }
    // GitHub has no qualifier for the key of an issue.
    expect(refused({ collection: 'issues', filters: [filter('key', 'in', 'a/b/issues/1')] })).toBe(true);
    expect(refused({ collection: 'nosuch' })).toBe(true);
    expect(refused({ filters: [filter('language', 'eq', 'Go')], order: [{ param: 'name', direction: 'asc' }] })).toBe(
      true,
    );
    expect(
      refused({
        order: [
          { param: 'stars', direction: 'asc' },
          { param: 'forks', direction: 'asc' },
        ],
      }),
    ).toBe(true);
    expect(refused({ page: { kind: 'cursor', cursor: 'x' } })).toBe(true);
    expect(refused({ page: { kind: 'cursor', cursor: '2.101' } })).toBe(true);
  });

  test('a page is a number and a size, and a cursor holds both', ({ expect }) => {
    expect(spelled({ page: { kind: 'number', page: 3 }, pageSize: 100 })).toBe('/user/repos?per_page=100&page=3');
    expect(spelled({ page: { kind: 'cursor', cursor: '4.25' }, pageSize: 100 })).toBe('/user/repos?per_page=25&page=4');
    expect(spelled({ pageSize: 500 })).toBe('/user/repos?per_page=100&page=1');
  });

  test('the token goes in a header and never in the address', ({ expect }) => {
    const request = requestOf({ filters: [filter('language', 'eq', 'Go')] }, 'not-a-real-token');
    expect(request.headers.get('authorization')).toBe('Bearer not-a-real-token');
    expect(request.url).not.toContain('not-a-real-token');
    expect(requestOf().headers.has('authorization')).toBe(false);
    const one = profile.requestOne(GITHUB_API, 'users', 'octocat', [], 'not-a-real-token');
    expect(one.headers.get('authorization')).toBe('Bearer not-a-real-token');
    expect(one.url).toBe(`${GITHUB_API}/users/octocat`);
  });

  test('a record has an address of its own', ({ expect }) => {
    const urlOf = (collection: string, id: string) => profile.requestOne(GITHUB_API, collection, id, []).url;
    expect(urlOf('repositories', 'dxos/dxos')).toBe(`${GITHUB_API}/repos/dxos/dxos`);
    expect(urlOf('issues', 'dxos/dxos/issues/7')).toBe(`${GITHUB_API}/repos/dxos/dxos/issues/7`);
    expect(urlOf('pulls', 'dxos/dxos/issues/7')).toBe(`${GITHUB_API}/repos/dxos/dxos/pulls/7`);
    expect(urlOf('orgs', 'dxos')).toBe(`${GITHUB_API}/orgs/dxos`);
    for (const [collection, id] of [
      ['repositories', 'dxos'],
      ['repositories', '../user'],
      ['repositories', 'dxos/..'],
      ['issues', 'dxos/dxos/issues/x'],
      ['users', 'a/b'],
      ['nosuch', 'a'],
    ]) {
      expect(() => urlOf(collection, id), `${collection} ${id}`).toThrow();
    }
  });

  const send = (service: ReturnType<typeof makeGitHubService>, request: Request) =>
    Effect.promise(() => service.fetch(request)).pipe(
      Effect.flatMap((response) => profile.response(response, request)),
    );

  const records = (answer: ServiceProfile.HttpRecords | 'limited'): ServiceProfile.HttpRecords => {
    if (answer === 'limited') {
      throw new Error('The service refused for rate');
    }
    return answer;
  };

  it.effect('pages through a search by the Link header, and counts the matches', () =>
    Effect.gen(function* () {
      const service = makeGitHubService(size);
      const filters = [filter('language', 'eq', 'Rust')];
      const first = records(yield* send(service, requestOf({ filters, pageSize: 10 })));
      expect(first).toMatchObject({ total: 15, cursor: '2.10' });
      expect(first.records).toHaveLength(10);
      expect(first.cut).toBeUndefined();
      const second = records(
        yield* send(service, requestOf({ filters, page: { kind: 'cursor', cursor: '2.10' }, pageSize: 50 })),
      );
      expect(second.records).toHaveLength(5);
      expect(second.cursor).toBeUndefined();
      expect(second.cut).toBeUndefined();
      const names = [...first.records, ...second.records].map(({ full_name }) => full_name);
      expect(new Set(names).size).toBe(15);
    }),
  );

  it.effect('a search past its cap is cut and never complete', () =>
    Effect.gen(function* () {
      const service = makeGitHubService({ ...size, issues: 3_000 });
      const filters = [filter('state', 'eq', 'open')];
      const ask = (page: ServiceProfile.HttpPage, pageSize = 100) =>
        send(service, requestOf({ collection: 'issues', filters, page, pageSize })).pipe(Effect.map(records));

      const ninth = yield* ask({ kind: 'cursor', cursor: '9.100' });
      expect(ninth).toMatchObject({ total: 1_500, cursor: '10.100' });
      expect(ninth.cut).toBeUndefined();
      const tenth = yield* ask({ kind: 'cursor', cursor: '10.100' });
      expect(tenth.records).toHaveLength(100);
      expect(tenth.cursor).toBeUndefined();
      expect(tenth.cut).toBe(true);
      // The service refuses the page after the cap, which holds no record.
      expect(yield* ask({ kind: 'number', page: 11 })).toEqual({ records: [], cut: true });
      // A page that would end above the cap is not asked for.
      const odd = yield* ask({ kind: 'cursor', cursor: '33.30' }, 30);
      expect(odd.cursor).toBeUndefined();
      expect(odd.cut).toBe(true);
    }),
  );

  it.effect('a search that timed out is cut', () =>
    Effect.gen(function* () {
      const service = makeGitHubService(size);
      service.setIncomplete(true);
      const answer = records(yield* send(service, requestOf({ filters: [filter('language', 'eq', 'Rust')] })));
      expect(answer.cut).toBe(true);
    }),
  );

  it.effect('the lists of the account are a part of what matches, and say so on their last page', () =>
    Effect.gen(function* () {
      const service = makeGitHubService(size);
      const first = records(yield* send(service, requestOf({ pageSize: 10 })));
      expect(first.cursor).toBe('2.10');
      expect(first.cut).toBeUndefined();
      const last = records(yield* send(service, requestOf({ page: { kind: 'cursor', cursor: '2.10' } })));
      expect(last.cursor).toBeUndefined();
      expect(last.cut).toBe(true);
      const involved = records(yield* send(service, requestOf({ collection: 'issues' })));
      expect(involved.cut).toBe(true);
      // The list of one account's repositories is whole.
      const owned = records(yield* send(service, requestOf({ filters: [filter('user', 'eq', 'org-1')] })));
      expect(owned.records.length).toBeGreaterThan(0);
      expect(owned.cut).toBeUndefined();
    }),
  );

  it.effect('an issue gains the owner and name of its repository, and a pull request the shape of an issue', () =>
    Effect.gen(function* () {
      const service = makeGitHubService(size);
      const [issue] = records(
        yield* send(service, requestOf({ collection: 'issues', filters: [filter('repo', 'eq', 'org-0/graph-0')] })),
      ).records;
      expect(issue).toMatchObject({ repository_owner: 'org-0', repository_name: 'graph-0', label_names: ['bug'] });

      const [pull] = records(
        yield* send(service, requestOf({ collection: 'pulls', filters: [filter('repo', 'eq', 'org-3/parser-3')] })),
      ).records;
      const key = String(pull.url).slice(`${GITHUB_API}/repos/`.length);
      const one = profile.requestOne(GITHUB_API, 'pulls', key, []);
      const [whole] = records(yield* send(service, one)).records;
      expect(whole).toMatchObject({
        url: pull.url,
        repository_url: pull.repository_url,
        repository_owner: 'org-3',
        additions: expect.any(Number),
        base: { ref: 'main' },
      });
      // A pull request is no issue, though it answers at the address of one.
      expect(records(yield* send(service, profile.requestOne(GITHUB_API, 'issues', key, []))).records).toEqual([]);
      // Nor is an organization a user.
      expect(records(yield* send(service, profile.requestOne(GITHUB_API, 'users', 'org-0', []))).records).toEqual([]);
      expect(records(yield* send(service, profile.requestOne(GITHUB_API, 'users', 'user-1', []))).records).toHaveLength(
        1,
      );
    }),
  );

  it.effect('an account or a repository the service cannot see has no record', () =>
    Effect.gen(function* () {
      const service = makeGitHubService(size);
      const gone = [filter('user', 'eq', 'nobody')];
      expect(yield* send(service, requestOf({ filters: gone }))).toEqual({ records: [] });
      expect(yield* send(service, requestOf({ filters: [...gone, filter('language', 'eq', 'Go')] }))).toEqual({
        records: [],
      });
    }),
  );

  const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    profile.response(Response.json(body, { status, headers }), new Request(`${GITHUB_API}/search/repositories?q=x`));

  it.effect('tells a rate limit from a refusal', () =>
    Effect.gen(function* () {
      expect(yield* answer(429, { message: 'Too many requests' })).toBe('limited');
      expect(yield* answer(403, { message: 'Forbidden' }, { 'x-ratelimit-remaining': '0' })).toBe('limited');
      expect(yield* answer(403, { message: 'Forbidden' }, { 'retry-after': '60' })).toBe('limited');
      expect(yield* answer(403, { message: 'You have exceeded a secondary rate limit.' })).toBe('limited');
      const forbidden = yield* Effect.flip(answer(403, { message: 'Resource not accessible by integration' }));
      expect(forbidden.message).toBe('GitHub answered 403');
      const unauthorized = yield* Effect.flip(answer(401, { message: 'Bad credentials' }));
      expect(unauthorized.message).toBe('GitHub answered 401: the token is refused');
      const invalid = yield* Effect.flip(answer(422, { message: 'Validation Failed' }));
      expect(invalid.message).toBe('GitHub answered 422: Validation Failed');
      expect((yield* Effect.flip(answer(500, 'down'))).message).toBe('GitHub answered 500');
    }),
  );

  it.effect('the search rate limit of the service is a limit', () =>
    Effect.gen(function* () {
      const service = makeGitHubService(size, { searchLimit: 1 });
      const request = () => requestOf({ filters: [filter('language', 'eq', 'Go')] });
      expect(yield* send(service, request())).not.toBe('limited');
      expect(yield* send(service, request())).toBe('limited');
      // A list is counted apart.
      expect(yield* send(service, requestOf())).not.toBe('limited');
    }),
  );
});
