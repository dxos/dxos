//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { type Database, EID, Feed, Filter, Obj } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as Finance from '@dxos/plugin-finance/Finance';

import { IbkrOperation } from '#types';

import { IBKR_CONNECTOR_ID } from './constants.ts';
import { createDailySyncTrigger, findSyncOperation, findSyncTrigger } from './sync.ts';

describe('createDailySyncTrigger', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('persists a sync operation and a daily timer trigger that runs it', async ({ expect }) => {
    const { db } = await createDatabase();
    const portfolio = addPortfolio(db);

    const trigger = createDailySyncTrigger(db, portfolio);
    await db.flush();

    expect(trigger.enabled).toBe(true);
    expect(trigger.spec?.kind).toBe('timer');

    const operations = await db.query(Filter.type(Operation.PersistentOperation)).run();
    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    expect(operations).toHaveLength(1);
    expect(triggers).toHaveLength(1);

    // The trigger and its operation are parented to the Portfolio so they cascade-delete with it.
    expect(Obj.getParent(trigger)?.id).toBe(portfolio.id);
    expect(Obj.getParent(operations[0])?.id).toBe(portfolio.id);
    // The sync operation takes the portfolio whose feed it syncs into.
    expect(trigger.input?.portfolio?.target?.id).toBe(portfolio.id);
  });

  test('reuses a provided operation instead of serializing a duplicate', async ({ expect }) => {
    const { db } = await createDatabase();
    const portfolio = addPortfolio(db);

    const operation = db.add(Operation.serialize(IbkrOperation.SyncPortfolioReport));
    const trigger = createDailySyncTrigger(db, portfolio, operation);
    await db.flush();

    const operations = await db.query(Filter.type(Operation.PersistentOperation)).run();
    expect(operations).toHaveLength(1);
    const eid = trigger.runnable?.uri ? EID.tryParse(trigger.runnable.uri) : undefined;
    expect(eid && EID.getEntityId(eid)).toBe(operation.id);
  });

  test('findSyncTrigger / findSyncOperation locate the created trigger', async ({ expect }) => {
    const { db } = await createDatabase();
    const portfolio = addPortfolio(db);

    const created = createDailySyncTrigger(db, portfolio);
    await db.flush();

    const operations = await db.query(Filter.type(Operation.PersistentOperation)).run();
    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    expect(findSyncOperation(operations, portfolio)).toBeDefined();
    expect(findSyncTrigger(triggers, operations, portfolio)?.id).toBe(created.id);
  });

  test('each portfolio has its own sync trigger', async ({ expect }) => {
    const { db } = await createDatabase();
    const first = addPortfolio(db);
    const second = addPortfolio(db);

    const created = createDailySyncTrigger(db, first);
    await db.flush();

    const operations = await db.query(Filter.type(Operation.PersistentOperation)).run();
    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    expect(findSyncTrigger(triggers, operations, first)?.id).toBe(created.id);
    expect(findSyncTrigger(triggers, operations, second)).toBeUndefined();
    // The first portfolio's operation is not up for adoption by the second.
    expect(findSyncOperation(operations, second)).toBeUndefined();
  });

  test('findSyncTrigger returns undefined before any sync trigger exists', ({ expect }) => {
    const portfolio = Finance.makePortfolio({ connector: IBKR_CONNECTOR_ID });
    expect(findSyncTrigger([], [], portfolio)).toBeUndefined();
    expect(findSyncOperation([], portfolio)).toBeUndefined();
  });

  const createDatabase = () =>
    builder.createDatabase({
      types: [Finance.Portfolio, Feed.Feed, Trigger.Trigger, Operation.PersistentOperation],
    });

  const addPortfolio = (db: Database.Database): Finance.Portfolio =>
    db.add(Finance.makePortfolio({ connector: IBKR_CONNECTOR_ID }));
});
