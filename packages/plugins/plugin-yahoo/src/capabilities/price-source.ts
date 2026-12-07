//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Service from '@dxos/compute/Service';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as PriceSource from '@dxos/plugin-finance/PriceSource';

import { PRICE_HISTORY_SOURCE, fetchPriceHistory, yahooTicker } from '../services/index.ts';

/** Yahoo quotes every class but cash, which has no price. */
const ASSET_CLASSES = Finance.AssetClass.literals.filter((assetClass) => assetClass !== 'cash');

export const provider = Service.provideInstance(PriceSource.Contract, {
  id: 'yahoo',
  lifecycle: 'application',
  metadata: { name: PRICE_HISTORY_SOURCE, assetClasses: ASSET_CLASSES },
  make: () =>
    Layer.succeed(PriceSource.Contract, {
      history: ({ symbol, exchange, assetClass, range, since }) =>
        Effect.tryPromise({
          try: () =>
            fetchPriceHistory({
              ticker: yahooTicker({
                symbol,
                ...(exchange ? { exchange } : {}),
                ...(assetClass ? { assetClass } : {}),
              }),
              ...(range !== undefined ? { range } : {}),
              ...(since !== undefined ? { since } : {}),
            }),
          catch: (cause) =>
            new Service.CallError({
              message: cause instanceof Error ? cause.message : String(cause),
              cause,
              context: { key: PriceSource.Contract.key, member: 'history' },
            }),
        }),
    }),
});

export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(Capabilities.ServiceProvider, provider)),
);
