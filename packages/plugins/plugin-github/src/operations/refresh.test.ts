//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, Obj, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { AccessToken, Cursor } from '@dxos/link';
import { PullRequest, Repo } from '@dxos/types';

import { GitHubOperation } from '#types';

import {
  REFRESH_CRON,
  ensureRefreshTrigger,
  queryUnmergedPullRequests,
  queryUnpolledPullRequests,
  selectRefresh,
  selectRefreshBatch,
} from './refresh.ts';

describe('pull request refresh', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const setup = async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([Trigger.Trigger, PullRequest.PullRequest, Repo.Repo, Cursor.Cursor, AccessToken.AccessToken]);
    return db;
  };

  const run = <T>(db: Database.Database, effect: Effect.Effect<T, never, Database.Service>) =>
    effect.pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors);

  test('a space gets one remote timer trigger, however often it is ensured', async ({ expect }) => {
    const db = await setup();
    const first = await run(db, ensureRefreshTrigger());
    const second = await run(db, ensureRefreshTrigger());

    expect(second.id).toBe(first.id);
    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    expect(triggers).toHaveLength(1);
    expect(first.remote).toBe(true);
    expect(first.enabled).toBe(true);
    expect(first.spec).toEqual({ kind: 'timer', cron: REFRESH_CRON });
    expect(first.runnable?.uri).toBe(GitHubOperation.RefreshPullRequests.meta.key.toString());
  });

  test('a disabled refresh trigger is left disabled', async ({ expect }) => {
    const db = await setup();
    const trigger = await run(db, ensureRefreshTrigger());
    Obj.update(trigger, (trigger) => {
      trigger.enabled = false;
    });

    const ensured = await run(db, ensureRefreshTrigger());
    expect(ensured.id).toBe(trigger.id);
    expect(ensured.enabled).toBe(false);
  });

  test('migrates a legacy hourly refresh trigger forward to the 5-minute schedule', async ({ expect }) => {
    const db = await setup();
    const legacy = db.add(
      Trigger.make({
        enabled: true,
        remote: true,
        spec: Trigger.specTimer('17 * * * *'),
        runnable: Ref.fromURI(GitHubOperation.RefreshPullRequests.meta.key),
        input: {},
      }),
    );

    const ensured = await run(db, ensureRefreshTrigger());
    expect(ensured.id).toBe(legacy.id);
    expect(ensured.spec).toEqual({ kind: 'timer', cron: REFRESH_CRON });
  });

  test('only pull requests GitHub can still change are refreshed', async ({ expect }) => {
    const db = await setup();
    const make = (number: number, state: PullRequest.State) =>
      db.add(PullRequest.make({ owner: 'dxos', repo: 'dxos', number, title: `#${number}`, state }));
    make(1, 'open');
    make(2, 'draft');
    make(3, 'closed');
    make(4, 'merged');

    // A closed one can be reopened; a merged one cannot.
    const unmerged = await run(db, queryUnmergedPullRequests());
    expect(unmerged.map((pullRequest) => pullRequest.number).sort()).toEqual([1, 2, 3]);
  });

  test('pull requests in a bound repository are left to its sync', async ({ expect }) => {
    const db = await setup();
    const repo = db.add(Repo.make({ owner: 'dxos', name: 'dxos' }));
    const token = db.add(Obj.make(AccessToken.AccessToken, { source: 'github.com', token: 'tok' }));
    Cursor.advance(db.add(Cursor.makeExternal({ source: Ref.make(token), target: Ref.make(repo) })));
    db.add(PullRequest.make({ owner: 'dxos', repo: 'dxos', number: 1, title: '#1', state: 'open' }));
    db.add(PullRequest.make({ owner: 'dxos', repo: 'edge', number: 2, title: '#2', state: 'open' }));

    const unbound = await run(db, queryUnpolledPullRequests());
    expect(unbound.map((pullRequest) => pullRequest.repo)).toEqual(['edge']);
  });

  test('duplicates a racing peer created collapse to the lowest-id trigger', async ({ expect }) => {
    const db = await setup();
    const make = () =>
      db.add(
        Trigger.make({
          enabled: true,
          remote: true,
          spec: Trigger.specTimer(REFRESH_CRON),
          runnable: Ref.fromURI(GitHubOperation.RefreshPullRequests.meta.key),
          input: {},
        }),
      );
    const ids = [make().id, make().id].sort();

    const kept = await run(db, ensureRefreshTrigger());
    expect(kept.id).toBe(ids[0]);
    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    expect(triggers.map((trigger) => trigger.id)).toEqual([ids[0]]);
  });

  test('every run covers all open pull requests, and closed ones in turn', async ({ expect }) => {
    const db = await setup();
    const make = (state: PullRequest.State, count: number) =>
      Array.from({ length: count }, (_, number) =>
        db.add(PullRequest.make({ owner: 'dxos', repo: 'dxos', number, title: `#${number}`, state })),
      );
    const all = [...make('open', 60), ...make('closed', 120)];
    const seen = new Set<string>();
    for (let window = 0; window < 3; window++) {
      const batch = selectRefresh(all, window);
      expect(batch.filter(({ state }) => state === 'open')).toHaveLength(60);
      batch.forEach(({ id }) => seen.add(id));
    }
    expect(seen.size).toBe(180);
  });

  test('successive runs walk every open pull request in bounded batches', async ({ expect }) => {
    const db = await setup();
    const pullRequests = Array.from({ length: 5 }, (_, index) =>
      db.add(PullRequest.make({ owner: 'dxos', repo: 'dxos', number: index, title: `#${index}`, state: 'open' })),
    );

    expect(selectRefreshBatch(pullRequests, 0, 10)).toHaveLength(5);
    const seen = new Set<string>();
    for (let window = 0; window < 3; window++) {
      const batch = selectRefreshBatch(pullRequests, window, 2);
      expect(batch).toHaveLength(2);
      batch.forEach((pullRequest) => seen.add(pullRequest.id));
    }
    expect(seen.size).toBe(5);
  });
});
