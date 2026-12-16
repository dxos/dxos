//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Bitcoin } from '#types';

// Recorded from the public Esplora API by `scripts/record-fixtures.ts`.

/** Hal Finney's address: 61 transactions, received dust and swept out, balance 0. */
export const HAL = '1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3';

/** The address HAL's coins were swept to in {@link SWEEP_TXID}, then spent on. */
export const SWEPT_TO = 'bc1qgnw9tcpgg0mp2nw8xpuhrnyrp6z6ukf3p7u4f3';

/** The genesis block's address: unspendable coins, a balance and no spends. */
export const GENESIS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';

/** HAL's newest transaction: three of its outputs, swept to {@link SWEPT_TO} for a 697 sat fee. */
export const SWEEP_TXID = 'e31936f0da1c10d717d29f3dcd3c4a606eda1da79a799ecbf25023a5cffad31c';

const read = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../services/__fixtures__/${name}.json`, import.meta.url)), 'utf8');

/** An address's recorded `GET /address/:address`. */
export const addressFixture = (address: string): Bitcoin.EsploraAddress =>
  Schema.decodeUnknownSync(Schema.fromJsonString(Bitcoin.EsploraAddress))(read(`address-${address}`));

/** An address's recorded transaction pages, newest first. */
export const pagesFixture = (address: string): readonly (readonly Bitcoin.EsploraTransaction[])[] =>
  Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.Array(Bitcoin.EsploraTransaction))))(
    read(`txs-${address}`),
  );

/** Every recorded transaction of an address, newest first. */
export const transactionsFixture = (address: string): readonly Bitcoin.EsploraTransaction[] =>
  pagesFixture(address).flat();
