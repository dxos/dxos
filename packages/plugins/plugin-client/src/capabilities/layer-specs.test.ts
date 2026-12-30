//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as SqlError from 'effect/sql/SqlError';
import { describe, onTestFinished, test } from 'vitest';

import { Client } from '@dxos/client';
import { TestBuilder } from '@dxos/client/testing';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as SqlService from '@dxos/compute/SqlService';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';

await Harness.preload({ plugins: [ClientPlugin.make({})] });

describe('SqlService of the app', () => {
  test('reaches the new worker after the tab that ran the old one closes', async ({ expect }) => {
    const { harness, closeOther } = await twoTabs();
    await harness.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlService.SqlService;
        const select = { database: 'test', sql: 'SELECT 1 AS one', params: [] };
        expect(yield* sql.execute(select)).toEqual([{ one: 1 }]);

        // Holds the host's connection, so the statement beside it gets no answer.
        const { transaction } = yield* sql.begin({ database: 'test' });
        const stopped = yield* Effect.forkChild(sql.execute(select), { startImmediately: true });
        yield* Fiber.interrupt(stopped);
        const byItself = yield* Fiber.await(stopped);
        expect(Exit.isFailure(byItself) && Cause.hasInterruptsOnly(byItself.cause)).toBe(true);

        const cutOff = yield* Effect.forkChild(sql.execute(select), { startImmediately: true });
        const closed = yield* Effect.forkChild(Effect.promise(closeOther), { startImmediately: true });
        expect(yield* Effect.flip(Fiber.join(cutOff))).toMatchObject({
          _tag: 'SqlError',
          reason: { _tag: 'ConnectionError' },
        });

        // Between the two workers a call fails like any other, which an interrupt or a defect would not.
        const between = sql.execute(select).pipe(Effect.retry({ while: SqlError.isSqlError }));
        expect(yield* between).toEqual([{ one: 1 }]);
        yield* Fiber.join(closed);
        // Begun on the old worker, which took it along.
        expect(yield* Effect.flip(sql.execute({ ...select, transaction }))).toMatchObject({ _tag: 'SqlError' });
        expect(yield* Effect.flip(sql.commit({ transaction }))).toMatchObject({ _tag: 'SqlError' });
      }).pipe(Effect.provide(ServiceBroker.provide({}, SqlService.SqlService))),
    );
  });
});

/** The app in a tab that takes over the worker once `closeOther` closes the tab that runs it. */
const twoTabs = async () => {
  const testBuilder = new TestBuilder();
  onTestFinished(() => testBuilder.destroy());
  const leader = await testBuilder.createDedicatedWorkerClientServices().open();
  const other = await new Client({ services: leader }).initialize();
  await other.halo.createIdentity();

  const services = await testBuilder.createDedicatedWorkerClientServices().open();
  const client = await new Client({ services }).initialize();
  const harness = await Harness.createComposerTestApp({ plugins: [ClientPlugin.make({ client })] });
  onTestFinished(() => harness[Symbol.asyncDispose]());

  const closeOther = async () => {
    const reconnected = services.reconnected.waitForCount(1);
    await other.destroy();
    await reconnected;
  };
  return { harness, closeOther };
};
