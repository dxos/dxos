//
// Copyright 2026 DXOS.org
//

// Records the explorer responses the tests replay: `node scripts/record-fixtures.ts` from the package directory.
// Each row keeps only the fields the parser reads, so the committed fixtures stay small.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE_URL = 'https://eth.blockscout.com/api';

/** Public addresses whose histories the tests replay; see `src/testing/fixtures.ts` for what each one shows. */
const ADDRESSES = ['0x12952fdb3664942d595f1288db96174979827100', '0x1eb93726e0bdcf2980182e63b0fe181fe6da00e6'];

/** The keyless API bans bursts for many minutes, so requests are spaced well apart. */
const SPACING_MS = 2_000;

const FIELDS: Record<string, readonly string[]> = {
  txlist: ['hash', 'blockNumber', 'timeStamp', 'from', 'to', 'value', 'gasUsed', 'gasPrice', 'isError'],
  txlistinternal: [
    'hash',
    'transactionHash',
    'blockNumber',
    'timeStamp',
    'from',
    'to',
    'value',
    'isError',
    'traceId',
    'index',
  ],
  tokentx: [
    'hash',
    'blockNumber',
    'timeStamp',
    'from',
    'to',
    'value',
    'contractAddress',
    'tokenName',
    'tokenSymbol',
    'tokenDecimal',
    'logIndex',
    'tokenID',
  ],
};

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;

const pick = (value: unknown, keys: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(keys.flatMap((key) => (field(value, key) === undefined ? [] : [[key, field(value, key)]])));

const getResult = async (params: Record<string, string>): Promise<unknown> => {
  await new Promise((resolve) => setTimeout(resolve, SPACING_MS));
  const url = `${BASE_URL}?${new URLSearchParams({ module: 'account', ...params }).toString()}`;
  const response = await fetch(url);
  const body: unknown = await response.json();
  const result = field(body, 'result');
  if (!response.ok || (field(body, 'status') === '0' && !Array.isArray(result))) {
    throw new Error(`GET ${url} failed (${response.status}): ${String(field(body, 'message'))}`);
  }
  return result;
};

const write = (name: string, data: unknown) => {
  const path = fileURLToPath(new URL(`../src/services/__fixtures__/${name}.json`, import.meta.url));
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  console.log('wrote', path);
};

for (const address of ADDRESSES) {
  write(`balance-${address}`, await getResult({ action: 'balance', address, tag: 'latest' }));
  for (const action of Object.keys(FIELDS)) {
    const rows = await getResult({
      action,
      address,
      startblock: '0',
      endblock: '99999999',
      sort: 'asc',
      page: '1',
      offset: '1000',
    });
    write(
      `${action}-${address}`,
      (Array.isArray(rows) ? rows : []).map((row) => pick(row, FIELDS[action])),
    );
  }
}
