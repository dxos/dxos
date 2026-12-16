//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { DXN, Type } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import { ETHEREUM_CHAIN } from '../constants.ts';

/** Which explorer list a raw event came from. */
export const EventKind = Schema.Literals(['transaction', 'internal', 'token']);
export type EventKind = Schema.Schema.Type<typeof EventKind>;

/**
 * One row of an address's history as the explorer API returned it — a transaction, an internal (contract) transfer of
 * ether, or an ERC-20 transfer — kept in the account's own feed (`Finance.Account.feed`) and keyed by its kind,
 * transaction hash and position. Materializing reads these, so the ledger can be rebuilt without touching the chain
 * again.
 */
export const RawEvent = Schema.Struct({
  kind: EventKind,
  hash: Schema.String,
  /** The address whose history listed it; that address's next sync starts from its block. */
  address: Schema.String,
  /** Explorer row JSON (`txlist`, `txlistinternal` or `tokentx`). */
  json: Schema.String,
  blockNumber: Schema.Number,
  /** Block time, Unix seconds. */
  timeStamp: Schema.Number,
}).pipe(Type.makeObject(DXN.make('org.dxos.type.ethereum.event', '0.1.0')));

export type RawEvent = Type.InstanceType<typeof RawEvent>;

/** Whether a value is a watch-only account this plugin syncs: a `crypto` `Finance.Account` on chain `ethereum`. */
export const isAccount = (value: unknown): value is Finance.Account =>
  Finance.isAccount(value) && value.kind === 'crypto' && value.chain === ETHEREUM_CHAIN;

//
// Explorer (Etherscan-compatible) responses; every number is a decimal string. Transient, never persisted as objects.
//

/** `module=account&action=txlist` row. */
export const ExplorerTransaction = Schema.Struct({
  hash: Schema.String,
  blockNumber: Schema.String,
  timeStamp: Schema.String,
  from: Schema.String,
  /** Empty on a contract creation. */
  to: Schema.optional(Schema.NullOr(Schema.String)),
  /** Wei. */
  value: Schema.String,
  gasUsed: Schema.String,
  /** Wei per gas actually paid. */
  gasPrice: Schema.String,
  /** `1` when the transaction reverted: it moved nothing but still paid its fee. */
  isError: Schema.optional(Schema.String),
});
export type ExplorerTransaction = Schema.Schema.Type<typeof ExplorerTransaction>;

/** `module=account&action=txlistinternal` row: ether a contract moved within a transaction. */
export const ExplorerInternal = Schema.Struct({
  /** Etherscan names the transaction `hash`, Blockscout `transactionHash`. */
  hash: Schema.optional(Schema.String),
  transactionHash: Schema.optional(Schema.String),
  blockNumber: Schema.String,
  timeStamp: Schema.String,
  from: Schema.String,
  to: Schema.optional(Schema.NullOr(Schema.String)),
  value: Schema.String,
  isError: Schema.optional(Schema.String),
  /** Etherscan's position of the call (`0_1`); Blockscout's is `index`. */
  traceId: Schema.optional(Schema.String),
  index: Schema.optional(Schema.String),
});
export type ExplorerInternal = Schema.Schema.Type<typeof ExplorerInternal>;

/** `module=account&action=tokentx` row: one ERC-20 transfer. */
export const ExplorerTokenTransfer = Schema.Struct({
  hash: Schema.String,
  blockNumber: Schema.String,
  timeStamp: Schema.String,
  from: Schema.String,
  to: Schema.String,
  /** Base units of the token. */
  value: Schema.String,
  contractAddress: Schema.String,
  tokenName: Schema.optional(Schema.String),
  tokenSymbol: Schema.optional(Schema.String),
  tokenDecimal: Schema.optional(Schema.String),
  logIndex: Schema.optional(Schema.String),
  /** Present on NFT transfers, which some explorers mix into the list. */
  tokenID: Schema.optional(Schema.String),
});
export type ExplorerTokenTransfer = Schema.Schema.Type<typeof ExplorerTokenTransfer>;

/** Every explorer answer: `status` `1` with a list, or `0` with an empty list or an error message in `result`. */
export const ExplorerEnvelope = Schema.Struct({
  status: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
  result: Schema.Unknown,
});
export type ExplorerEnvelope = Schema.Schema.Type<typeof ExplorerEnvelope>;

/** The transaction a raw internal transfer belongs to. */
export const internalHash = (row: ExplorerInternal): string => row.hash ?? row.transactionHash ?? '';

//
// Addresses
//

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** Whether a string is a hex Ethereum address. A shape check only: names (ENS) are not resolved. */
export const isAddress = (value: string): boolean => ADDRESS.test(value);

/** An address as stored: lower-cased, the case explorers report, so comparisons need no checksum. */
export const normalizeAddress = (value: string): string => value.trim().toLowerCase();

/** Addresses from free text: separated by commas, whitespace or new lines, normalized and deduplicated. */
export const parseAddresses = (text: string): string[] => [
  ...new Set(
    text
      .split(/[\s,;]+/)
      .filter((part) => part.length > 0)
      .map(normalizeAddress),
  ),
];
