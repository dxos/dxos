//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { HAL, SWEEP_TXID, SWEPT_TO, transactionsFixture } from '../testing/fixtures.ts';
import { movementsOf, toBtc } from './movements.ts';

const transactions = [...transactionsFixture(HAL), ...transactionsFixture(SWEPT_TO)];
const byId = (txid: string) => {
  const transaction = transactions.find((candidate) => candidate.txid === txid);
  if (!transaction) {
    throw new Error(`no fixture transaction ${txid}`);
  }
  return transaction;
};

describe('movementsOf', () => {
  test('a sweep out of the account is a withdrawal of what left plus the fee the account paid', ({ expect }) => {
    expect(movementsOf(byId(SWEEP_TXID), new Set([HAL]))).toEqual([
      {
        kind: 'withdrawal',
        txid: SWEEP_TXID,
        date: '2026-10-22T09:36:44.000Z',
        quantity: -0.00041987,
        counterparty: SWEPT_TO,
      },
      { kind: 'fee', txid: SWEEP_TXID, date: '2026-10-22T09:36:44.000Z', quantity: -0.00000697 },
    ]);
  });

  test('a payment in is a deposit from the payer, with no fee', ({ expect }) => {
    const [movement, ...rest] = movementsOf(
      byId('da9567ddb8685e4c3bdd205a9b695d618bb8d41105c66719607c6c2e6938e195'),
      new Set([HAL]),
    );
    expect(rest).toEqual([]);
    expect(movement).toMatchObject({ kind: 'deposit', quantity: 0.00011301 });
    expect(movement.counterparty).toBeDefined();
  });

  test('a transfer between two addresses of the account counts only its fee', ({ expect }) => {
    expect(movementsOf(byId(SWEEP_TXID), new Set([HAL, SWEPT_TO]))).toEqual([
      { kind: 'fee', txid: SWEEP_TXID, date: '2026-10-22T09:36:44.000Z', quantity: -0.00000697 },
    ]);
  });

  test('a transaction the account takes no part in makes no movement', ({ expect }) => {
    expect(movementsOf(byId(SWEEP_TXID), new Set(['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa']))).toEqual([]);
  });

  test('every recorded transaction of the address moves its coins', ({ expect }) => {
    const movements = transactionsFixture(HAL).flatMap((transaction) => movementsOf(transaction, new Set([HAL])));
    expect(movements.filter((movement) => movement.kind === 'deposit')).toHaveLength(55);
    expect(movements.filter((movement) => movement.kind === 'withdrawal')).toHaveLength(6);
    expect(movements.filter((movement) => movement.kind === 'fee')).toHaveLength(5);
  });

  test('satoshis convert to bitcoin without float noise', ({ expect }) => {
    expect(toBtc(41_987)).toBe(0.00041987);
    expect(toBtc(5_774_016_643)).toBe(57.74016643);
  });
});
