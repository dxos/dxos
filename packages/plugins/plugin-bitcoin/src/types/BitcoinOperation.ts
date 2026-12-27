//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, DXN, Feed, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import * as Bitcoin from './Bitcoin.ts';

/** What one sync changed. */
export const SyncSummary = Schema.Struct({
  accounts: Schema.Number.annotate({ description: 'Bitcoin accounts synced.' }),
  fetched: Schema.Number.annotate({ description: "Chain transactions newly stored in the accounts' feeds." }),
  transactions: Schema.Number.annotate({ description: 'Ledger transactions (receives, sends, fees) newly recorded.' }),
  balances: Schema.Array(
    Schema.Struct({
      account: Schema.String,
      quantity: Schema.Number.annotate({ description: 'Confirmed balance, in BTC.' }),
    }),
  ),
});
export type SyncSummary = Schema.Schema.Type<typeof SyncSummary>;

const LedgerTypes = [
  Feed.Feed,
  Bitcoin.RawTransaction,
  Finance.Portfolio,
  Finance.Account,
  Finance.Instrument,
  Finance.Lot,
  Finance.Transaction,
];

/** Adds a watch-only Bitcoin account to a portfolio and schedules its daily sync; syncs nothing itself. */
export const AddAccount = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.bitcoin.addAccount'),
    name: 'Add Bitcoin account',
    description:
      'Add a watch-only Bitcoin account (public addresses, or a wallet’s extended public key — xpub, ypub, zpub — never private keys) to a finance portfolio. Run SyncAccounts afterwards to read its balance and history. Adding addresses an account already has adds nothing.',
    icon: 'ph--currency-btc--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio).annotate({ description: 'Portfolio the account belongs to.' }),
    name: Schema.optional(Schema.String).annotate({ description: 'Account name; defaults to "Bitcoin".' }),
    addresses: Schema.Array(Schema.String).annotate({
      description:
        'Public Bitcoin addresses (1…, 3…, bc1…) or extended public keys (xpub…, ypub…, zpub…) the account holds; a key stands for every address its wallet has used.',
    }),
  }),
  output: Schema.Struct({
    account: Ref.Ref(Finance.Account),
    created: Schema.Boolean,
  }),
  types: [...LedgerTypes, Trigger.Trigger, Operation.PersistentOperation],
  services: [Database.Service],
});

/** Reads the chain for a portfolio's Bitcoin accounts and records what is new; driven by the daily timer trigger. */
export const SyncAccounts = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.bitcoin.syncAccounts'),
    name: 'Sync Bitcoin accounts',
    description:
      "Read the balances and transaction history of a portfolio's Bitcoin accounts from the chain, and record what is new.",
    icon: 'ph--arrows-clockwise--regular',
  },
  input: Schema.Struct({
    portfolio: Ref.Ref(Finance.Portfolio).annotate({ description: 'Portfolio whose Bitcoin accounts to sync.' }),
    account: Schema.optional(Ref.Ref(Finance.Account)).annotate({
      description: 'When set, sync only this account.',
    }),
    apiUrl: Schema.optional(Schema.String).annotate({
      description: 'Esplora API base URL; defaults to https://blockstream.info/api.',
    }),
  }),
  output: SyncSummary,
  types: LedgerTypes,
  services: [Database.Service, Operation.Service],
});
