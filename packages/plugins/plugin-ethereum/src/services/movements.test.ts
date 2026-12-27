//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  DISPERSE_PAYOUT,
  FORWARDED_TO,
  FORWARDER,
  TRADER,
  TRADER_SEND,
  TRADER_SENT_TO,
  byHash,
  eventsFixture,
} from '../testing/fixtures.ts';
import { movementsOf, toUnits } from './movements.ts';

const movementsFor = (address: string, own: readonly string[] = [address]) =>
  [...byHash(eventsFixture(address))].flatMap(([hash, events]) => movementsOf(hash, events, new Set(own)));

describe('toUnits', () => {
  test('converts base units at the asset decimals without float error', ({ expect }) => {
    expect(toUnits('1000000000000000000', 18)).toBe(1);
    expect(toUnits('693631560000000000', 18)).toBe(0.69363156);
    expect(toUnits('115301085', 6)).toBe(115.301085);
    expect(toUnits(-2_808_113_900_000n, 18)).toBe(-0.0000028081139);
    expect(toUnits('42', 0)).toBe(42);
  });
});

describe('movementsOf', () => {
  test('an internal ether payout is a deposit from the contract that paid it', ({ expect }) => {
    const payout = movementsFor(FORWARDER).filter((movement) => movement.hash === DISPERSE_PAYOUT);
    expect(payout).toEqual([
      expect.objectContaining({
        kind: 'deposit',
        quantity: 0.00004800822752312,
        asset: expect.objectContaining({ symbol: 'ETH' }),
        counterparty: '0xd152f549545093347a162dce210e7293f1452150',
      }),
    ]);
  });

  test('a token sent in a transaction the account sent is a withdrawal of the token plus an ether fee', ({
    expect,
  }) => {
    const movements = movementsFor(FORWARDER);
    const sent = movements.filter((movement) => movement.kind === 'withdrawal' && movement.asset.symbol === 'USDC');
    expect(sent).toHaveLength(9);
    const fees = movements.filter((movement) => movement.kind === 'fee');
    // Every transaction the forwarder sent pays a fee, and nothing it only received does.
    expect(fees).toHaveLength(9);
    expect(new Set(fees.map((fee) => fee.hash))).toEqual(new Set(sent.map((movement) => movement.hash)));
    expect(fees.every((fee) => fee.asset.symbol === 'ETH' && fee.quantity < 0)).toBe(true);
    expect(sent[0]).toMatchObject({
      quantity: -115.301085,
      asset: { symbol: 'USDC', decimals: 6, contract: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
      counterparty: FORWARDED_TO,
    });
  });

  test('a token transfer someone else sent costs the account no fee', ({ expect }) => {
    const movements = movementsFor(TRADER);
    const ren = movements.filter((movement) => movement.asset.symbol === 'REN');
    expect(ren.map((movement) => [movement.kind, movement.quantity])).toEqual([
      ['deposit', 510.473],
      ['withdrawal', -510.473],
    ]);
    const renHashes = new Set(ren.map((movement) => movement.hash));
    expect(movements.some((movement) => movement.kind === 'fee' && renHashes.has(movement.hash))).toBe(false);
  });

  test("a transfer between the account's own addresses counts only its fee", ({ expect }) => {
    const alone = movementsFor(TRADER).filter((movement) => movement.hash === TRADER_SEND);
    expect(alone.map((movement) => movement.kind)).toEqual(['withdrawal', 'fee']);
    expect(alone[0].quantity).toBe(-0.69363156);

    const together = movementsFor(TRADER, [TRADER, TRADER_SENT_TO]).filter((movement) => movement.hash === TRADER_SEND);
    expect(together).toEqual([alone[1]]);
  });

  test('forwarding to an own address nets out, leaving only what came from outside', ({ expect }) => {
    const movements = movementsFor(FORWARDER, [FORWARDER, FORWARDED_TO]);
    expect(movements.filter((movement) => movement.kind === 'withdrawal')).toEqual([]);
    // Ether the other address sent for gas is not income either.
    expect(
      movements.filter((movement) => movement.kind === 'deposit' && movement.counterparty === FORWARDED_TO),
    ).toEqual([]);
  });
});
