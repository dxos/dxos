//
// Copyright 2026 DXOS.org
//

// Records the Esplora responses the tests replay: `node scripts/record-fixtures.ts` from the package directory.
// Each transaction keeps only the fields the parser reads, so the committed fixtures stay small.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE_URL = 'https://blockstream.info/api';

/** Public addresses: Hal Finney's (received the first bitcoin transaction), and the address his coins were swept to. */
const ADDRESSES = ['1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3', 'bc1qgnw9tcpgg0mp2nw8xpuhrnyrp6z6ukf3p7u4f3'];

/** The genesis block's address, recorded for its balance only: it holds coins nobody can spend. */
const BALANCE_ONLY = ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'];

const MAX_PAGES = 3;

const getJson = async (path: string): Promise<unknown> => {
  const response = await fetch(`${BASE_URL}${path}`);
  if (!response.ok) {
    throw new Error(`GET ${path} failed (${response.status})`);
  }
  return response.json();
};

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const pick = (value: unknown, keys: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(keys.flatMap((key) => (field(value, key) === undefined ? [] : [[key, field(value, key)]])));

const trimTransaction = (tx: unknown) => ({
  ...pick(tx, ['txid', 'fee']),
  status: pick(field(tx, 'status'), ['confirmed', 'block_height', 'block_time']),
  vin: list(field(tx, 'vin')).map((input) => ({
    ...pick(input, ['txid', 'vout', 'is_coinbase']),
    prevout: pick(field(input, 'prevout'), ['scriptpubkey_address', 'value']),
  })),
  vout: list(field(tx, 'vout')).map((output) => pick(output, ['scriptpubkey_address', 'value'])),
});

const write = (name: string, data: unknown) => {
  const path = fileURLToPath(new URL(`../src/services/__fixtures__/${name}.json`, import.meta.url));
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  console.log('wrote', path);
};

for (const address of [...ADDRESSES, ...BALANCE_ONLY]) {
  write(`address-${address}`, await getJson(`/address/${address}`));
}

for (const address of ADDRESSES) {
  const pages: unknown[][] = [];
  let last: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const txs = list(await getJson(last ? `/address/${address}/txs/chain/${last}` : `/address/${address}/txs`));
    pages.push(txs.map(trimTransaction));
    if (txs.length < 25) {
      break;
    }
    last = String(field(txs.at(-1), 'txid'));
  }
  write(`txs-${address}`, pages);
}
