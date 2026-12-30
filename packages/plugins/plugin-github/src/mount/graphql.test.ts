//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import { describe, onTestFinished, test } from 'vitest';

import { Database } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as Graphql from '@dxos/echo-graphql';
import { makeGitHubService } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import * as GitHubMount from './GitHubMount.ts';
import * as GitHubGraphql from './graphql.ts';

const SIZE = { orgs: 4, users: 12, repositories: 60, issues: 400 };

const setup = async () => {
  const builder = await new EchoTestBuilder().open();
  onTestFinished(async () => {
    await builder.close();
  });
  const { db } = await builder.createDatabase({ types: GitHubMount.types });
  const service = makeGitHubService(SIZE);
  const scope = Scope.makeUnsafe();
  onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
  await EffectEx.runPromise(GitHubMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)));
  const schema = Result.getOrThrowWith(
    Graphql.makeSchema({ types: GitHubMount.types }),
    (error) => new Error(error.message),
  );
  const run = (text: string, options?: Graphql.QueryOptions) =>
    EffectEx.runPromise(Graphql.execute(schema, db, text, options));
  return { service, schema, run };
};

const NESTED = `{
  repo(
    where: { language: { eq: "TypeScript" }, stars: { gte: 100 } }
    orderBy: [{ field: stars, direction: DESC }]
    limit: 3
  ) {
    name
    owner
    stars
    language
    organization { name }
    issueByRepository(where: { state: { eq: "open" } }, limit: 2) {
      number
      state
      issueAuthor { target { nickname } }
    }
  }
}`;

const NestedResult = Schema.Struct({
  repo: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      owner: Schema.String,
      stars: Schema.Number,
      language: Schema.String,
      organization: Schema.Struct({ name: Schema.String }),
      issueByRepository: Schema.Array(
        Schema.Struct({
          number: Schema.Number,
          state: Schema.String,
          issueAuthor: Schema.Array(Schema.Struct({ target: Schema.Struct({ nickname: Schema.String }) })),
        }),
      ),
    }),
  ),
});

const pathOf = (request: string): string => new URL(request, 'https://api.github.com').pathname;

const paramsOf = (request: string): URLSearchParams => new URL(request, 'https://api.github.com').searchParams;

describe('GraphQL over the GitHub mount', () => {
  test('the schema has a root field for each mounted type and relation', async ({ expect }) => {
    const { schema } = await setup();
    const text = Graphql.print(schema);
    for (const field of [
      'repo',
      'issue',
      'pullRequest',
      'person',
      'organization',
      'issueAuthor',
      'pullRequestAuthor',
    ]) {
      expect(text).toContain(`\n  ${field}(where:`);
    }
  });

  test('a nested query resolves refs, referrers and relations', async ({ expect }) => {
    const { run } = await setup();
    const { data, errors } = await run(NESTED);
    expect(errors).toBeUndefined();
    const { repo: repos } = Schema.decodeUnknownSync(NestedResult)(data);
    expect(repos).toHaveLength(3);
    expect(repos.every(({ language, stars }) => language === 'TypeScript' && stars >= 100)).toBe(true);
    const stars = repos.map((repo) => repo.stars);
    expect(stars).toEqual(stars.toSorted((first, second) => second - first));
    // The owner of each is an organization of the fake, which its ref reads.
    expect(repos.every(({ owner, organization }) => organization.name === owner)).toBe(true);
    const issues = repos.flatMap((repo) => repo.issueByRepository);
    expect(issues.length).toBeGreaterThan(0);
    expect(repos.every((repo) => repo.issueByRepository.length <= 2)).toBe(true);
    expect(issues.every(({ state, issueAuthor }) => state === 'open' && issueAuthor.length === 1)).toBe(true);
  });

  test('where and orderBy reach GitHub as one search, and a nested list is one search for all its parents', async ({
    expect,
  }) => {
    const { service, run } = await setup();
    const { data } = await run(NESTED);
    const { repo: repos } = Schema.decodeUnknownSync(NestedResult)(data);

    const [root, ...rest] = service.requests;
    expect(pathOf(root)).toBe('/search/repositories');
    expect(paramsOf(root).get('q')).toBe('fork:true language:TypeScript stars:>=100');
    expect(paramsOf(root).get('sort')).toBe('stars');
    expect(paramsOf(root).get('order')).toBe('desc');
    // Nothing reads a whole list to filter it here.
    expect(service.requests.map(pathOf)).not.toContain('/user/repos');

    const searches = rest.filter((request) => pathOf(request) === '/search/issues');
    expect(searches).toHaveLength(1);
    expect(paramsOf(searches[0]).get('q')?.split(' ').toSorted()).toEqual(
      ['is:issue', 'state:open', ...repos.map(({ owner, name }) => `repo:${owner}/${name}`)].toSorted(),
    );
  });

  test('a nested query costs one search for each list, and a read of each object no list gave', async ({ expect }) => {
    const { service, run } = await setup();
    const { data, extensions } = await run(NESTED);
    const { repo: repos } = Schema.decodeUnknownSync(NestedResult)(data);
    const issues = repos.flatMap((repo) => repo.issueByRepository);
    const authors = new Set(issues.flatMap(({ issueAuthor }) => issueAuthor.map(({ target }) => target.nickname)));
    const owners = new Set(repos.map(({ owner }) => owner));
    // A search for the root and one for the issues of all of it, whose rows are not read again by their keys; an
    // organization and an author are in no list, so each is read once.
    expect(service.requests).toHaveLength(2 + owners.size + authors.size);
    expect(service.requests.filter((request) => request.startsWith('/repos/'))).toEqual([]);
    // The open issues of the three fit the page read for them.
    expect(extensions).toBeUndefined();
  });

  test('the query the assistant sends gives the tree, and a misspelled field gives its error', async ({ expect }) => {
    const builder = await new EchoTestBuilder().open();
    onTestFinished(async () => {
      await builder.close();
    });
    const { db } = await builder.createDatabase({ types: GitHubMount.types });
    const service = makeGitHubService(SIZE);
    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
    await EffectEx.runPromise(GitHubMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)));
    const ask = (text: string) =>
      GitHubGraphql.query(text).pipe(Effect.provide(Database.layer(db)), EffectEx.runPromise);

    const { repo: repos } = Schema.decodeUnknownSync(NestedResult)((await ask(NESTED)).data);
    expect(repos).toHaveLength(3);
    expect(repos.flatMap((repo) => repo.issueByRepository).length).toBeGreaterThan(0);

    const asked = service.requests.length;
    const wrong = await ask('{ repo(limit: 1) { nam } }');
    expect(wrong.data).toBeUndefined();
    expect(wrong.errors?.[0]).toContain('Cannot query field "nam"');
    expect(service.requests).toHaveLength(asked);
  });

  test('a nested list that fills what was read for it is reported truncated', async ({ expect }) => {
    const { run } = await setup();
    const text = `{
      repo(where: { language: { eq: "TypeScript" } }, limit: 3) {
        issueByRepository(limit: 2) { number }
      }
    }`;
    expect((await run(text)).extensions).toBeUndefined();
    // Six issues are read for the three, which one repository alone can fill.
    const { errors, extensions } = await run(text, { batchLimit: 1 });
    expect(errors).toBeUndefined();
    expect(extensions).toEqual({ truncated: ['repo.issueByRepository'] });
  });
});
