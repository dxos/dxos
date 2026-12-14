//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, DXN, Feed, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import * as Ethereum from './Ethereum.ts';

/** What one sync changed. */
export const SyncSummary = Schema.Struct({
  accounts: Schema.Number.annotate({ description: 'Ethereum accounts synced.' }),
  fetched: Schema.Number.annotate({
    description:
      'Chain events (transactions, internal transfers, token transfers) newly stored in the accounts’ feeds.',
  }),
  transactions: Schema.Number.annotate({ description: 'Ledger transactions (receives, sends, fees) newly recorded.' }),
  balances: Schema.Array(
    Schema.Struct({
      account: Schema.String,
      symbol: Schema.String,
      quantity: Schema.Number.annotate({ description: 'Balance in the asset’s own units.' }),
    }),
  ),
});
export type SyncSummary = Schema.Schema.Type<typeof SyncSummary>;

const LedgerTypes = [
  Feed.Feed,
  Ethereum.RawEvent,
  Finance.Portfolio,
  Finance.Account,
  Finance.Instrument,
  Finance.Lot,
  Finance.Transaction,
];

/** Adds a watch-only Ethereum account to a portfolio and schedules its daily sync; syncs nothing itself. */
export const AddAccount = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.ethereum.addAccount'),
    name: 'Add Ethereum account',
    description:
      'Add a watch-only Ethereum account (one or more public 0x addresses, never keys) to a finance portfolio. Run SyncAccounts afterwards to read its balances and history.',
    icon: 'ph--currency-eth--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio).annotate({ description: 'Portfolio the account belongs to.' }),
    name: Schema.optional(Schema.String).annotate({ description: 'Account name; defaults to "Ethereum".' }),
    addresses: Schema.Array(Schema.String).annotate({
      description: 'Public Ethereum addresses (0x followed by 40 hex digits) the account holds.',
    }),
  }),
  output: Schema.Struct({
    account: Ref.Ref(Finance.Account),
    created: Schema.Boolean,
  }),
  types: [...LedgerTypes, Trigger.Trigger, Operation.PersistentOperation],
  services: [Database.Service],
});

/** Reads the chain for a portfolio's Ethereum accounts and records what is new; driven by the daily timer trigger. */
export const SyncAccounts = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.ethereum.syncAccounts'),
    name: 'Sync Ethereum accounts',
    description:
      "Read the ether and ERC-20 balances and transaction history of a portfolio's Ethereum accounts from a block explorer, and record what is new.",
    icon: 'ph--arrows-clockwise--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio).annotate({ description: 'Portfolio whose Ethereum accounts to sync.' }),
    account: Schema.optional(Ref.Ref(Finance.Account)).annotate({
      description: 'When set, sync only this account.',
    }),
    apiUrl: Schema.optional(Schema.String).annotate({
      description:
        'Etherscan-compatible API base URL; defaults to the explorer connection, else https://eth.blockscout.com/api.',
    }),
  }),
  output: SyncSummary,
  types: LedgerTypes,
  services: [Credential.CredentialsService, Database.Service, Operation.Service],
});
