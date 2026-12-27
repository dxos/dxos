//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, EID, Filter, Obj, Ref } from '@dxos/echo';
import type * as Finance from '@dxos/plugin-finance/Finance';

import { BitcoinOperation } from '#types';

import { BITCOIN_SYNC_CRON } from '../constants.ts';

const SYNC_OPERATION_KEY = String(BitcoinOperation.SyncAccounts.meta.key);

/** Entity id of a trigger's runnable; its ref URI is relative or absolute depending on persistence state. */
const runnableId = (trigger: Trigger.Trigger): string | undefined => {
  const uri = trigger.runnable?.uri;
  const eid = uri !== undefined ? EID.tryParse(uri) : undefined;
  return eid !== undefined ? EID.getEntityId(eid) : undefined;
};

/**
 * Creates the portfolio's daily Bitcoin sync — a timer trigger on {@link BITCOIN_SYNC_CRON} running
 * {@link BitcoinOperation.SyncAccounts} — unless it has one. Both are parented to the portfolio so they cascade-delete
 * with it; the user turns the trigger off from the portfolio's automations.
 */
export const ensureDailySync = Effect.fn('ensureDailySync')(function* (portfolio: Finance.Portfolio) {
  const operations = yield* Database.query(Filter.type(Operation.PersistentOperation)).run;
  const syncOperationIds = new Set(
    operations
      .filter((operation) => String(Operation.getKey(operation)) === SYNC_OPERATION_KEY)
      .map((operation) => operation.id),
  );
  const triggers = yield* Database.query(Filter.type(Trigger.Trigger)).run;
  const existing = triggers.find(
    (trigger) =>
      trigger.spec?.kind === 'timer' &&
      Obj.getParent(trigger)?.id === portfolio.id &&
      syncOperationIds.has(runnableId(trigger) ?? ''),
  );
  if (existing) {
    return existing;
  }

  const operation = yield* Database.add(Operation.serialize(BitcoinOperation.SyncAccounts));
  Obj.setParent(operation, portfolio);
  return yield* Database.add(
    Trigger.make({
      [Obj.Parent]: portfolio,
      enabled: true,
      spec: Trigger.specTimer(BITCOIN_SYNC_CRON),
      runnable: Ref.make(operation),
      input: { portfolio: Ref.make(portfolio) },
    }),
  );
});
