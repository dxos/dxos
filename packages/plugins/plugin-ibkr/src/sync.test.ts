//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { type Database, Feed, Filter, Obj } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';

import { Ibkr } from '#types';

import { SYNC_OPERATION_KEY, createDailySyncTrigger, findSyncTrigger } from './sync.ts';

describe('createDailySyncTrigger', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('creates a daily timer trigger that refs the sync operation by key', async ({ expect }) => {
    const { db } = await createDatabase();
    const portfolio = addPortfolio(db);

    const trigger = createDailySyncTrigger(db, portfolio);
    await db.flush();

    expect(trigger.enabled).toBe(true);
    expect(trigger.spec?.kind).toBe('timer');
    expect(trigger.runnable?.uri).toBe(SYNC_OPERATION_KEY);

    // The operation is resolved from the registry, so the space holds no copy of it.
    const operations = await db.query(Filter.type(Operation.Definition)).run();
    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    expect(operations).toHaveLength(0);
    expect(triggers).toHaveLength(1);

    // The trigger is parented to the Portfolio so it cascade-deletes with it.
    expect(Obj.getParent(trigger)?.id).toBe(portfolio.id);
  });

  test('findSyncTrigger locates the created trigger', async ({ expect }) => {
    const { db } = await createDatabase();
    const portfolio = addPortfolio(db);

    const created = createDailySyncTrigger(db, portfolio);
    await db.flush();

    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    expect(findSyncTrigger(triggers)?.id).toBe(created.id);
  });

  test('findSyncTrigger returns undefined before any sync trigger exists', ({ expect }) => {
    expect(findSyncTrigger([])).toBeUndefined();
  });

  const createDatabase = () =>
    builder.createDatabase({
      types: [Ibkr.Portfolio, Feed.Feed, Trigger.Trigger, Operation.Definition],
    });

  const addPortfolio = (db: Database.Database): Ibkr.Portfolio => {
    const portfolio = Ibkr.makePortfolio();
    db.add(portfolio);
    return portfolio;
  };
});
