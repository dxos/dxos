//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import { Bitcoin, BitcoinOperation } from '#types';

import { BITCOIN_CHAIN, BITCOIN_INSTITUTION } from '../constants.ts';
import { BitcoinAddressError } from '../errors.ts';
import { isWatchable } from '../services/index.ts';
import { ensureDailySync } from './daily-sync.ts';
import { accountsOf } from './ledger.ts';

const handler: Operation.WithHandler<typeof BitcoinOperation.AddAccount> = BitcoinOperation.AddAccount.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, name, addresses: given }) {
      const portfolio = yield* Database.load(portfolioRef);
      const addresses = Bitcoin.parseAddresses(given.join('\n'));
      const invalid = addresses.filter((address) => !isWatchable(address));
      if (addresses.length === 0 || invalid.length > 0) {
        return yield* Effect.fail(
          new BitcoinAddressError({
            message:
              invalid.length > 0 ? `Not a Bitcoin address: ${invalid.join(', ')}` : 'Enter at least one address.',
          }),
        );
      }

      // The same addresses in the same portfolio are the same account, so adding them twice adds nothing.
      const sameAddresses = (account: Finance.Account) =>
        [...(account.addresses ?? [])].sort().join(',') === [...addresses].sort().join(',');
      const existing = (yield* accountsOf(portfolio)).find(sameAddresses);
      if (existing) {
        // An account made another way may lack the trigger that syncs it.
        yield* ensureDailySync(portfolio);
        return { account: Ref.make(existing), created: false };
      }

      const account = yield* Database.add(
        Finance.makeAccount({
          [Obj.Meta]: { keys: [{ source: BITCOIN_CHAIN, id: [...addresses].sort().join(',') }] },
          [Obj.Parent]: portfolio,
          name: name?.trim() || BITCOIN_INSTITUTION,
          institution: BITCOIN_INSTITUTION,
          kind: 'crypto',
          chain: BITCOIN_CHAIN,
          addresses,
        }),
      );
      yield* ensureDailySync(portfolio);
      return { account: Ref.make(account), created: true };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
