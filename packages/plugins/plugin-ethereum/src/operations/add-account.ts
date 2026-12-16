//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { Ethereum, EthereumOperation } from '#types';

import { ETHEREUM_CHAIN, ETHEREUM_INSTITUTION } from '../constants.ts';
import { EthereumAddressError } from '../errors.ts';
import { ensureDailySync } from './daily-sync.ts';

const handler: Operation.WithHandler<typeof EthereumOperation.AddAccount> = EthereumOperation.AddAccount.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, name, addresses: given }) {
      const portfolio = yield* Database.load(portfolioRef);
      const addresses = Ethereum.parseAddresses(given.join('\n'));
      const invalid = addresses.filter((address) => !Ethereum.isAddress(address));
      if (addresses.length === 0 || invalid.length > 0) {
        return yield* Effect.fail(
          new EthereumAddressError({
            message:
              invalid.length > 0 ? `Not an Ethereum address: ${invalid.join(', ')}` : 'Enter at least one address.',
          }),
        );
      }

      // The address set is the account's key and its number: the same addresses in the same portfolio are the same
      // account, and two accounts of one name but other addresses stay apart.
      const sorted = [...addresses].sort().join(',');
      const { account, created } = yield* Ledger.resolveAccount(
        {
          key: { source: ETHEREUM_CHAIN, id: sorted },
          name: name?.trim() || ETHEREUM_INSTITUTION,
          institution: ETHEREUM_INSTITUTION,
          number: sorted,
          kind: 'crypto',
          chain: ETHEREUM_CHAIN,
          addresses,
        },
        portfolio,
        // An account moved to another portfolio keeps its identity rather than forking.
        { acrossPortfolios: true },
      );
      // Also for an account found rather than created: one made another way may lack the trigger that syncs it. A found
      // account may sit in another portfolio, whose trigger is the one that syncs it.
      const holder = Obj.getParent(account);
      yield* ensureDailySync(Finance.isPortfolio(holder) ? holder : portfolio);
      return { account: Ref.make(account), created };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
