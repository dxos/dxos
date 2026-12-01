//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { type Database, Obj, Ref } from '@dxos/echo';

import { Ibkr, IbkrOperation } from '#types';

import { IBKR_SYNC_CRON } from './constants.ts';

/** Stable string form of the sync operation's key, which a sync trigger refs it by. */
export const SYNC_OPERATION_KEY = String(IbkrOperation.SyncPortfolioReport.meta.key);

/**
 * The space's daily-sync timer trigger: the timer trigger that runs the sync operation. The sync
 * operation is space-scoped (it finds the feed by kind), so there is at most one.
 */
export const findSyncTrigger = (triggers: readonly Trigger.Trigger[]): Trigger.Trigger | undefined =>
  triggers.find((trigger) => trigger.spec?.kind === 'timer' && trigger.runnable?.uri === SYNC_OPERATION_KEY);

/**
 * Creates the daily IBKR portfolio-sync trigger for a space: a timer trigger on {@link IBKR_SYNC_CRON}
 * that runs the {@link IbkrOperation.SyncPortfolioReport} operation, referenced by its key. The
 * trigger is created enabled and is then toggled on/off from the portfolio properties panel.
 *
 * The trigger is parented to the owning {@link Ibkr.Portfolio} so it cascade-deletes with it and stays
 * grouped under the visible object rather than floating at space root.
 */
export const createDailySyncTrigger = (db: Database.Database, portfolio: Ibkr.Portfolio): Trigger.Trigger =>
  db.add(
    Trigger.make({
      [Obj.Parent]: portfolio,
      enabled: true,
      spec: Trigger.specTimer(IBKR_SYNC_CRON),
      runnable: Ref.make(Operation.definitionOf(IbkrOperation.SyncPortfolioReport)),
    }),
  );
