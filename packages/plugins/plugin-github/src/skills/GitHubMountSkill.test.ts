//
// Copyright 2026 DXOS.org
//

import * as Exit from 'effect/Exit';
import * as Result from 'effect/Result';
import * as Scope from 'effect/Scope';
import { describe, onTestFinished, test } from 'vitest';

import * as Skill from '@dxos/compute/Skill';
import { DXN, Filter, Obj, Query, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as Graphql from '@dxos/echo-graphql';
import { makeGitHubService } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { Issue } from '@dxos/types';

import { GitHubOperation } from '#types';

import * as GitHubMount from '../mount/GitHubMount.ts';
import * as GitHubMountSkill from './GitHubMountSkill.ts';
import * as GitHubSkill from './GitHubSkill.ts';

describe('GitHubMountSkill', () => {
  test('gives the query tool and names every type of the mount', ({ expect }) => {
    const skill = GitHubMountSkill.make();
    expect(GitHubMountSkill.key).not.toBe(GitHubSkill.key);
    expect(skill.tools).toEqual(
      Skill.toolDefinitions({ operations: [SpaceOperation.QueryObjects, GitHubOperation.QueryGraphql] }),
    );
    // Every name the guide gives the agent is a field of the schema it will ask.
    const schema = Graphql.print(Result.getOrThrow(Graphql.makeSchema({ types: GitHubMount.types })));
    const guide = skill.instructions.source.target?.content ?? '';
    for (const field of [
      'issueByRepository',
      'pullRequestByRepository',
      'repoByOrganization',
      'issueAuthor',
      'pullRequestAuthor',
    ]) {
      expect(guide).toContain(field);
      expect(schema).toContain(`\n  ${field}(`);
    }
    // The query tool asks by type, and a relation is found from one of its ends.
    for (const type of GitHubMount.types.filter((type) => !Type.isRelation(type))) {
      expect(skill.instructions.source.target?.content).toContain(Type.getTypename(type));
    }
  });

  // The shape the query tool sends: a bare typename, with and without text.
  test('a query by typename and text reaches GitHub, and a query by text alone does not', async ({ expect }) => {
    const builder = await new EchoTestBuilder().open();
    onTestFinished(async () => {
      await builder.close();
    });
    const { db } = await builder.createDatabase({ types: GitHubMount.types });
    const service = makeGitHubService({ orgs: 2, users: 6, repositories: 12, issues: 80 });
    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
    await EffectEx.runPromise(GitHubMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)));

    const typed = Filter.type(DXN.make(Type.getTypename(Issue.Issue)));
    const text = Filter.text('graph', { type: 'full-text' });
    const found = await db.query(Query.select(text).select(typed).limit(10)).run();
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((row) => Obj.getLabel(row)?.includes('graph'))).toBe(true);
    expect(service.requests.at(-1)).toContain('is%3Aissue');

    const asked = service.requests.length;
    expect(await db.query(Query.select(text).limit(10)).run()).toHaveLength(0);
    expect(service.requests).toHaveLength(asked);
  });
});
