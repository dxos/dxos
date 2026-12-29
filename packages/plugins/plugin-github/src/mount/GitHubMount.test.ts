//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import { assert, describe, onTestFinished, test } from 'vitest';

import { Filter, Obj, Order, Query, Ref, Relation } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { type GitHubServiceOptions, makeGitHubService } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { MANAGED_ACCESS_TOKEN } from '@dxos/protocols';
import { Issue, Organization, Person, PullRequest, Repo } from '@dxos/types';

import { Authorship } from '#types';

import * as GitHubMount from './GitHubMount.ts';

const SIZE = { orgs: 4, users: 12, repositories: 60, issues: 400 };

const TOKEN = 'not-a-real-token';

const openDatabase = async () => {
  const builder = await new EchoTestBuilder().open();
  onTestFinished(async () => {
    await builder.close();
  });
  const { db } = await builder.createDatabase({ types: GitHubMount.types });
  return db;
};

/** A space with the fake service mounted for as long as the test runs. */
const setup = async (options: GitHubServiceOptions = {}, key?: string) => {
  const db = await openDatabase();
  const service = makeGitHubService(SIZE, options);
  const scope = Scope.makeUnsafe();
  onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
  const attached = await EffectEx.runPromise(
    GitHubMount.attach(db, { fetch: service.fetch, key }).pipe(Scope.provide(scope)),
  );
  return { db, service, scope, ...attached };
};

describe('GitHubMount', () => {
  test('attaches, answers a typed query, and detaches', async ({ expect }) => {
    const { db, service, scope } = await setup();
    // Attaching asks the service nothing.
    expect(service.requests).toHaveLength(0);

    const repos = await db.query(Filter.type(Repo.Repo)).run();
    expect(repos.length).toBeGreaterThan(0);
    expect(repos.every((repo) => Obj.instanceOf(Repo.Repo, repo))).toBe(true);
    expect(repos.every((repo) => repo.name.length > 0 && repo.owner.length > 0 && repo.defaultBranch === 'main')).toBe(
      true,
    );
    expect(repos.every((repo) => repo.url === `https://github.com/${repo.owner}/${repo.name}`)).toBe(true);

    await EffectEx.runPromise(Scope.close(scope, Exit.void));
    expect(await db.query(Filter.type(Repo.Repo)).run()).toHaveLength(0);
  });

  test('a query with no filter reads what the account has, and a filter searches all of GitHub', async ({ expect }) => {
    const { db, service } = await setup();
    await db.query(Filter.type(Repo.Repo)).run();
    expect(service.requests.at(-1)).toMatch(/^\/user\/repos\?/);

    const typed = await db.query(Filter.type(Repo.Repo, { language: 'TypeScript' })).run();
    expect(service.requests.at(-1)).toMatch(/^\/search\/repositories\?/);
    expect(typed.length).toBeGreaterThan(0);
    expect(typed.every((repo) => repo.language === 'TypeScript')).toBe(true);

    const starred = await db
      .query(Query.select(Filter.type(Repo.Repo, { stars: Filter.gte(400) })).orderBy(Order.property('stars', 'desc')))
      .run();
    expect(starred.length).toBeGreaterThan(0);
    expect(starred.every((repo) => (repo.stars ?? 0) >= 400)).toBe(true);
    const stars = starred.map((repo) => repo.stars ?? 0);
    expect(stars).toEqual(stars.toSorted((a, b) => b - a));
  });

  test('an issue names its repository and its author, and neither is a pull request', async ({ expect }) => {
    const { db } = await setup();
    const issues = await db.query(Filter.type(Issue.Issue, { state: 'open' })).run();
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.url?.includes('/issues/') && issue.state === 'open')).toBe(true);

    const [issue] = issues;
    expect(issue.description).toBeDefined();
    expect(issue.labels?.length).toBeGreaterThan(0);
    expect(issue.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const repository = await issue.repository?.load();
    assert(repository && Obj.instanceOf(Repo.Repo, repository));
    expect(repository).toMatchObject({ owner: issue.owner, name: issue.repo });

    // Every issue of the repository is found from it.
    const ofRepository = await db.query(Filter.type(Issue.Issue, { repository: Ref.make(repository) })).run();
    expect(ofRepository.map(({ id }) => id)).toContain(issue.id);
    expect(ofRepository.every((other) => other.owner === issue.owner && other.repo === issue.repo)).toBe(true);

    const authors = await db.query(Query.select(Filter.id(issue.id)).sourceOf(Authorship.IssueAuthor)).run();
    expect(authors).toHaveLength(1);
    const author = Relation.getTarget(authors[0]);
    expect(Obj.instanceOf(Person.Person, author)).toBe(true);
    expect(author).toMatchObject({ nickname: issue.author });

    // An owner is a qualifier of the search too.
    const owned = await db.query(Filter.type(Issue.Issue, { owner: issue.owner })).run();
    expect(owned.length).toBeGreaterThan(0);
    expect(owned.every((other) => other.owner === issue.owner)).toBe(true);

    const pulls = await db.query(Filter.type(PullRequest.PullRequest, { state: 'open' })).run();
    expect(pulls.length).toBeGreaterThan(0);
    expect(pulls.every((pull) => pull.url?.includes('/pull/'))).toBe(true);
    expect(pulls.some(({ id }) => issues.some((other) => other.id === id))).toBe(false);
  });

  test('a repository names the organization that owns it', async ({ expect }) => {
    const { db } = await setup();
    const [repo] = await db.query(Filter.type(Repo.Repo, { owner: 'org-1' })).run();
    const organization = await repo.organization?.load();
    expect(organization && Obj.instanceOf(Organization.Organization, organization)).toBe(true);
    expect(organization).toMatchObject({ name: 'org-1', image: 'https://avatars.example/org-1' });
  });

  test('a pull request of a list holds no branch until its whole record is read', async ({ expect }) => {
    const { db, service, mounted } = await setup();
    const [pull] = await db.query(Filter.type(PullRequest.PullRequest, { state: 'open' })).run();
    expect(pull.headBranch).toBeUndefined();
    expect(pull.additions).toBeUndefined();

    const asked = service.requests.length;
    expect(await EffectEx.runPromise(mounted.complete(pull))).toBe(pull);
    expect(pull).toMatchObject({ baseBranch: 'main', headBranch: `change-${pull.number}` });
    expect(pull.additions).toBeGreaterThan(0);
    expect(pull.headSha).toBeDefined();
    expect(service.requests.slice(asked)).toEqual([`/repos/${pull.owner}/${pull.repo}/pulls/${pull.number}`]);
    // What the list gave is kept.
    expect(pull.title.length).toBeGreaterThan(0);
    expect(pull.state).toBe('open');
  });

  test('a user of a list holds no full name until the whole record is read', async ({ expect }) => {
    const { db, mounted } = await setup();
    const [person] = await db.query(Filter.type(Person.Person)).run();
    expect(person.nickname).toMatch(/^user-/);
    expect(person.fullName).toBeUndefined();
    await EffectEx.runPromise(mounted.complete(person));
    expect(person.fullName).toMatch(/^User /);
  });

  test('a search that GitHub cuts at its cap is reported truncated', async ({ expect }) => {
    const { projection } = await setup({ maxResults: 100 });
    const page = await EffectEx.runPromise(
      projection.run(Query.select(Filter.type(Issue.Issue, { state: 'open' })).ast, { limit: 500 }),
    );
    expect(page.objects.length).toBeGreaterThan(0);
    expect(page.objects.length).toBeLessThanOrEqual(100);
    expect(page.sources).toMatchObject([{ mount: 'github', state: 'ok', truncated: true }]);
  });

  test('a rate limit is reported as limited and not as an empty answer', async ({ expect }) => {
    const { projection } = await setup({ searchLimit: 0 });
    const page = await EffectEx.runPromise(
      projection.run(Query.select(Filter.type(Issue.Issue, { state: 'open' })).ast, { limit: 10 }),
    );
    expect(page.objects).toHaveLength(0);
    expect(page.sources).toMatchObject([{ mount: 'github', state: 'limited' }]);
  });

  test('sends the token as a header and keeps it out of every address and every report', async ({ expect }) => {
    const { db, service } = await setup({ token: TOKEN }, TOKEN);
    expect((await db.query(Filter.type(Repo.Repo)).run()).length).toBeGreaterThan(0);
    expect(service.authorizations.every((header) => header === `Bearer ${TOKEN}`)).toBe(true);
    expect(service.requests.some((request) => request.includes(TOKEN))).toBe(false);

    const refused = await setup({ token: 'another' }, TOKEN);
    const page = await EffectEx.runPromise(
      refused.projection.run(Query.select(Filter.type(Repo.Repo)).ast, { limit: 10 }),
    );
    expect(page.sources).toMatchObject([{ mount: 'github', state: 'failed' }]);
    expect(Object.keys(page.errors)).toEqual(['github']);
    expect(JSON.stringify(page)).not.toContain(TOKEN);
  });

  test('refuses the placeholder of a token that EDGE holds', async ({ expect }) => {
    const db = await openDatabase();
    const service = makeGitHubService(SIZE);
    const exit = await EffectEx.runPromise(
      GitHubMount.attach(db, { fetch: service.fetch, key: MANAGED_ACCESS_TOKEN }).pipe(Effect.scoped, Effect.exit),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    expect(service.requests).toHaveLength(0);
  });
});
