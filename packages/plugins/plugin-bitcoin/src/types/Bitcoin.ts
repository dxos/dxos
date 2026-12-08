//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { DXN, Type } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import { BITCOIN_CHAIN } from '../constants.ts';

/**
 * A confirmed transaction as the Esplora API returned it, kept in its account's feed (`Finance.Account.feed`)
 * and keyed by txid. Materializing reads these, so the ledger can be rebuilt without touching the chain again.
 */
export const RawTransaction = Schema.Struct({
  txid: Schema.String,
  /** The address whose history listed it; that address's next sync stops here. */
  address: Schema.String,
  /** Esplora transaction JSON (`GET /tx/:txid`). */
  json: Schema.String,
  blockHeight: Schema.Number,
  /** Block time, Unix seconds. */
  blockTime: Schema.Number,
}).pipe(Type.makeObject(DXN.make('org.dxos.type.bitcoin.transaction', '0.1.0')));

export type RawTransaction = Type.InstanceType<typeof RawTransaction>;

/** Whether a value is a watch-only account this plugin syncs: a `crypto` `Finance.Account` on chain `bitcoin`. */
export const isAccount = (value: unknown): value is Finance.Account =>
  Finance.isAccount(value) && value.kind === 'crypto' && value.chain === BITCOIN_CHAIN;

//
// Esplora responses (transient; never persisted as objects).
//

/** One output, or the output an input spends. Outputs with no standard script (OP_RETURN) carry no address. */
export const EsploraOutput = Schema.Struct({
  scriptpubkey_address: Schema.optional(Schema.String),
  value: Schema.Number,
});
export type EsploraOutput = Schema.Schema.Type<typeof EsploraOutput>;

export const EsploraInput = Schema.Struct({
  txid: Schema.optional(Schema.String),
  vout: Schema.optional(Schema.Number),
  is_coinbase: Schema.optional(Schema.Boolean),
  /** Null on a coinbase input, which spends nothing. */
  prevout: Schema.optional(Schema.NullOr(EsploraOutput)),
});
export type EsploraInput = Schema.Schema.Type<typeof EsploraInput>;

/** The fields of `GET /address/:address/txs` rows that are read. */
export const EsploraTransaction = Schema.Struct({
  txid: Schema.String,
  /** Satoshis. */
  fee: Schema.Number,
  status: Schema.Struct({
    confirmed: Schema.Boolean,
    block_height: Schema.optional(Schema.Number),
    block_time: Schema.optional(Schema.Number),
  }),
  vin: Schema.Array(EsploraInput),
  vout: Schema.Array(EsploraOutput),
});
export type EsploraTransaction = Schema.Schema.Type<typeof EsploraTransaction>;

const Stats = Schema.Struct({
  funded_txo_sum: Schema.Number,
  spent_txo_sum: Schema.Number,
  tx_count: Schema.Number,
});

/** `GET /address/:address`: confirmed (`chain_stats`) and unconfirmed (`mempool_stats`) totals, in satoshis. */
export const EsploraAddress = Schema.Struct({
  address: Schema.String,
  chain_stats: Stats,
});
export type EsploraAddress = Schema.Schema.Type<typeof EsploraAddress>;

//
// Addresses
//

/** Legacy (P2PKH `1…`, P2SH `3…`) Base58 addresses. */
const BASE58_ADDRESS = /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/;

/** SegWit (`bc1q…`) and Taproot (`bc1p…`) Bech32 addresses, in one case. */
const BECH32_ADDRESS = /^bc1[02-9ac-hj-np-z]{11,71}$/;

/**
 * Whether a string looks like a mainnet Bitcoin address. A shape check only, without checksums: a typo still reaches
 * Esplora, which rejects it when the account syncs.
 */
export const isAddress = (value: string): boolean =>
  BASE58_ADDRESS.test(value) || BECH32_ADDRESS.test(value.toLowerCase());

/**
 * Whether a string is shaped like a mainnet extended public key (`xpub…`, `ypub…`, `zpub…`): a wallet account whose
 * addresses the sync derives, since a hardware wallet hands out a new one for every receive.
 */
export const isExtendedKey = (value: string): boolean => /^[xyz]pub[1-9A-HJ-NP-Za-km-z]{100,112}$/.test(value.trim());

/** Whether a string is something an account can watch: an address or an extended public key. */
export const isWatchable = (value: string): boolean => isAddress(value) || isExtendedKey(value);

/** An address as stored: Bech32 lower-cased (the case Esplora reports), Base58 as written (it is case-sensitive). */
export const normalizeAddress = (value: string): string => {
  const trimmed = value.trim();
  return trimmed.toLowerCase().startsWith('bc1') ? trimmed.toLowerCase() : trimmed;
};

/** Addresses from free text: separated by commas, whitespace or new lines, normalized and deduplicated. */
export const parseAddresses = (text: string): string[] => [
  ...new Set(
    text
      .split(/[\s,;]+/)
      .filter((part) => part.length > 0)
      .map(normalizeAddress),
  ),
];
