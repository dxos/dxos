//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Trigger from '@dxos/compute/Trigger';
import { Filter, Migration, Obj, Ref } from '@dxos/echo';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Finance from '@dxos/plugin-finance/Finance';

import { IBKR_CONNECTOR_ID } from '../constants.ts';
import { SYNC_OPERATION_KEY } from '../sync.ts';
import * as IbkrLegacy from '../types/IbkrLegacy.ts';

/**
 * `ibkr.Portfolio` → `finance.portfolio`, synced by this connector. The object id is kept, so its feed of reports, its
 * lots and its sync trigger stay attached.
 */
export const portfolioToFinance = Migration.define({
  from: IbkrLegacy.Portfolio,
  to: Finance.Portfolio,
  transform: async ({ name, feed }) => ({ name, feed, connector: IBKR_CONNECTOR_ID }),
  // The legacy sync operation took no input and found its feed by kind; it now needs the portfolio it syncs.
  onMigration: async ({ object, db }) => {
    const triggers = await db.query(Filter.type(Trigger.Trigger)).run();
    for (const trigger of triggers) {
      if (Obj.getParent(trigger)?.id !== object.id || trigger.input?.portfolio !== undefined) {
        continue;
      }
      const runnable = await trigger.runnable?.tryLoad();
      if (runnable && Obj.getMeta(runnable).key === SYNC_OPERATION_KEY) {
        Obj.update(trigger, (trigger) => {
          trigger.input = { ...trigger.input, portfolio: Ref.make(object) };
        });
      }
    }
  },
});

/** `ibkr.Instrument` → `finance.instrument`: same fields, the legacy asset classes are a subset. */
export const instrumentToFinance = Migration.define({
  from: IbkrLegacy.Instrument,
  to: Finance.Instrument,
  transform: async ({ id: _id, ...fields }) => fields,
});

/** `ibkr.Lot` → `finance.lot`: refs keep resolving because the runner preserves the portfolio and instrument ids. */
export const lotToFinance = Migration.define({
  from: IbkrLegacy.Lot,
  to: Finance.Lot,
  transform: async ({ id: _id, portfolio, instrument, ...fields }) => ({
    ...fields,
    portfolio: Ref.fromURI(portfolio.uri),
    instrument: Ref.fromURI(instrument.uri),
  }),
});

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(ClientCapabilities.Migration, [portfolioToFinance, instrumentToFinance, lotToFinance]);
  }),
);
