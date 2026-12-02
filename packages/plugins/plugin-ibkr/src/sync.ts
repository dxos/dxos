//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { type Database, EID, Obj, Ref } from '@dxos/echo';
import type * as Finance from '@dxos/plugin-finance/Finance';

import { IbkrOperation } from '#types';

import { IBKR_SYNC_CRON } from './constants.ts';

/** Stable string form of the sync operation's key, used to recognize its serialized record. */
export const SYNC_OPERATION_KEY = String(IbkrOperation.SyncPortfolioReport.meta.key);

/** Entity id of a trigger's referenced runnable, or undefined if it has none. */
const triggerFunctionId = (trigger: Trigger.Trigger): string | undefined => {
  const uri = trigger.runnable?.uri;
  const eid = uri !== undefined ? EID.tryParse(uri) : undefined;
  return eid !== undefined ? EID.getEntityId(eid) : undefined;
};

/**
 * The portfolio's serialized {@link IbkrOperation.SyncPortfolioReport} operation, if present: one parented to the
 * portfolio, else an orphan (unparented) one that can be adopted.
 */
export const findSyncOperation = (
  operations: readonly Operation.PersistentOperation[],
  portfolio: Finance.Portfolio,
): Operation.PersistentOperation | undefined => {
  const candidates = operations.filter((operation) => String(Operation.getKey(operation)) === SYNC_OPERATION_KEY);
  return (
    candidates.find((operation) => Obj.getParent(operation)?.id === portfolio.id) ??
    candidates.find((operation) => Obj.getParent(operation) === undefined)
  );
};

/**
 * The portfolio's daily-sync timer trigger: the timer trigger parented to the portfolio whose runnable is a
 * serialized sync operation. Each portfolio syncs into its own feed, so each has its own trigger.
 */
export const findSyncTrigger = (
  triggers: readonly Trigger.Trigger[],
  operations: readonly Operation.PersistentOperation[],
  portfolio: Finance.Portfolio,
): Trigger.Trigger | undefined => {
  const syncOperationIds = new Set(
    operations
      .filter((operation) => String(Operation.getKey(operation)) === SYNC_OPERATION_KEY)
      .map((operation) => operation.id),
  );
  // The ref's URI form varies (relative vs. fully-qualified) by persistence state; compare the
  // invariant entity id instead.
  return triggers.find(
    (trigger) =>
      trigger.spec?.kind === 'timer' &&
      Obj.getParent(trigger)?.id === portfolio.id &&
      syncOperationIds.has(triggerFunctionId(trigger) ?? ''),
  );
};

/**
 * Creates the portfolio's daily IBKR sync trigger: a timer trigger on {@link IBKR_SYNC_CRON} that runs
 * {@link IbkrOperation.SyncPortfolioReport} with the portfolio as input. Reuses the passed serialized operation when
 * given, otherwise serializes a fresh one. The trigger is created enabled and is then toggled on/off from the
 * portfolio properties panel.
 *
 * The trigger and its serialized operation are parented to the portfolio so they cascade-delete with it and stay
 * grouped under the visible object rather than floating at space root.
 */
export const createDailySyncTrigger = (
  db: Database.Database,
  portfolio: Finance.Portfolio,
  operation?: Operation.PersistentOperation,
): Trigger.Trigger => {
  const op = operation ?? db.add(Operation.serialize(IbkrOperation.SyncPortfolioReport));
  Obj.setParent(op, portfolio);
  return db.add(
    Trigger.make({
      [Obj.Parent]: portfolio,
      enabled: true,
      spec: Trigger.specTimer(IBKR_SYNC_CRON),
      runnable: Ref.make(op),
      input: { portfolio: Ref.make(portfolio) },
    }),
  );
};
