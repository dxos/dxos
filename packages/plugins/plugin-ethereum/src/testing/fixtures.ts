//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Ethereum } from '#types';

import { type ChainEvent } from '../services/index.ts';

// Recorded from the public Blockscout API by `scripts/record-fixtures.ts`.

/**
 * Receives USDC and forwards it to {@link FORWARDED_TO}, which pays its gas in ether; three internal ether payouts from
 * a Disperse contract. 14 transactions, 3 internal transfers, 20 USDC transfers.
 */
export const FORWARDER = '0x12952fdb3664942d595f1288db96174979827100';

/** Sends the forwarder ether for gas and receives its USDC. */
export const FORWARDED_TO = '0x0abbc482fbd91dbf413e3d6cc5622e03552ac13a';

/** Receives ether, REN, KEEP and USDC and sends them on: 16 transactions, 14 token transfers. */
export const TRADER = '0x1eb93726e0bdcf2980182e63b0fe181fe6da00e6';

/** Where {@link TRADER} sent its first ether, in {@link TRADER_SEND}. */
export const TRADER_SENT_TO = '0xfa52274dd61e1643d2205169732f29114bc240b3';

/** TRADER's second transaction: 0.69363156 ETH to {@link TRADER_SENT_TO}. */
export const TRADER_SEND = '0x641054429bade166f71ae3f4589c5c67d63266df4a817174baf77d14f4c2350f';

/** The forwarder's first internal transfer: ether paid out by the Disperse contract. */
export const DISPERSE_PAYOUT = '0x82e02a1545c598a9b7e7ff36d75861065b49d40739fbf3143f7da125cffbc1e1';

const read = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../services/__fixtures__/${name}.json`, import.meta.url)), 'utf8');

const decode = <A, I>(schema: Schema.Codec<A, I>, name: string): A =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))(read(name));

/** An address's recorded ether balance, in wei. */
export const balanceFixture = (address: string): bigint => BigInt(decode(Schema.String, `balance-${address}`));

/** An address's recorded transactions, oldest first. */
export const transactionsFixture = (address: string) =>
  decode(Schema.Array(Ethereum.ExplorerTransaction), `txlist-${address}`);

/** An address's recorded internal transfers, oldest first. */
export const internalFixture = (address: string) =>
  decode(Schema.Array(Ethereum.ExplorerInternal), `txlistinternal-${address}`);

/** An address's recorded token transfers, oldest first. */
export const tokenTransfersFixture = (address: string) =>
  decode(Schema.Array(Ethereum.ExplorerTokenTransfer), `tokentx-${address}`);

/** Every recorded event of an address. */
export const eventsFixture = (address: string): ChainEvent[] => [
  ...transactionsFixture(address).map((row) => ({ kind: 'transaction' as const, row })),
  ...internalFixture(address).map((row) => ({ kind: 'internal' as const, row })),
  ...tokenTransfersFixture(address).map((row) => ({ kind: 'token' as const, row })),
];

/** The transaction hash an event belongs to. */
export const hashOf = (event: ChainEvent): string =>
  event.kind === 'internal' ? Ethereum.internalHash(event.row) : event.row.hash;

/** Events grouped by transaction, in first-seen order. */
export const byHash = (events: readonly ChainEvent[]): Map<string, ChainEvent[]> => {
  const groups = new Map<string, ChainEvent[]>();
  for (const event of events) {
    groups.set(hashOf(event), [...(groups.get(hashOf(event)) ?? []), event]);
  }
  return groups;
};
