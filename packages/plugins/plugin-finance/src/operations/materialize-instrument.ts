//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import { foreignKeyEquals, mergeForeignKeys } from '../services/index.ts';

const defaultForeignKeys = ({
  key,
  symbol,
  exchange,
  extraKeys,
}: {
  key: { source: string; id: string };
  symbol: string;
  exchange?: string;
  extraKeys?: readonly { source: string; id: string }[];
}) => {
  const derived: { source: string; id: string }[] = [];
  if (exchange) {
    derived.push({ source: Finance.TRADINGVIEW_SOURCE, id: `${exchange.toUpperCase()}:${symbol.toUpperCase()}` });
  }
  return mergeForeignKeys([key], [...(extraKeys ?? []), ...derived]);
};

/** Sources whose id names one security, so two different ids under one of them are two securities. */
const SECURITY_ID_SOURCES = new Set<string>([Finance.ISIN_SOURCE, Finance.CUSIP_SOURCE, Finance.IBKR_CONID_SOURCE]);

/** Whether an instrument holds a security id that differs from one given under the same source. */
const contradicts = (instrument: Finance.Instrument, keys: readonly { source: string; id: string }[]): boolean =>
  Obj.getMeta(instrument).keys.some(
    (held) =>
      SECURITY_ID_SOURCES.has(held.source) &&
      keys.some((given) => given.source === held.source && given.id !== held.id),
  );

/** Two stated values agree when either is absent or they are the same, ignoring case. */
const agrees = (left: string | undefined, right: string | undefined): boolean =>
  left === undefined || right === undefined || left.toUpperCase() === right.toUpperCase();

const handler: Operation.WithHandler<typeof FinanceOperation.MaterializeInstrument> =
  FinanceOperation.MaterializeInstrument.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ key, name, symbol, exchange, assetClass, currency, extraKeys }) {
        const keys = defaultForeignKeys({ key, symbol, exchange, extraKeys });
        const existing = yield* Database.query(Query.select(Filter.foreignKeys(Finance.Instrument, keys))).run;
        if (existing.length > 0) {
          const instrument = existing[0];
          // Idempotent materialization via a different alias (e.g. conid/CUSIP) must not drop the keys
          // it was found by: fold any newly-learned foreign keys onto the matched instrument.
          const learned = keys.filter(
            (foreignKey) => !Obj.getMeta(instrument).keys.some((entry) => foreignKeyEquals(entry, foreignKey)),
          );
          if (learned.length > 0) {
            Obj.update(instrument, (instrument) => {
              Obj.getMeta(instrument).keys.push(...learned);
            });
          }
          return { instrument: Ref.make(instrument), created: false };
        }

        // A security keyed once by ticker and once by ISIN or broker id shares no key, only its symbol.
        const namesakes = (yield* Database.query(Filter.type(Finance.Instrument)).run).filter(
          (candidate) =>
            !Finance.isFxInstrument(candidate) &&
            candidate.symbol.toUpperCase() === symbol.toUpperCase() &&
            agrees(candidate.exchange, exchange) &&
            agrees(candidate.currency, currency) &&
            agrees(candidate.assetClass, assetClass) &&
            !contradicts(candidate, keys),
        );
        if (namesakes.length === 1) {
          const [instrument] = namesakes;
          Obj.update(instrument, (instrument) => {
            Obj.getMeta(instrument).keys.push(...keys);
            instrument.exchange ??= exchange;
            instrument.currency ??= currency;
            instrument.assetClass ??= assetClass;
          });
          return { instrument: Ref.make(instrument), created: false };
        }

        const instrument = yield* Database.add(
          Finance.makeInstrument({
            keys,
            name: name ?? symbol,
            symbol,
            exchange,
            assetClass,
            currency,
          }),
        );
        return { instrument: Ref.make(instrument), created: true };
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
