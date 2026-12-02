//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { Pipeline } from '@dxos/pipeline';

import * as BankStage from './BankStage.ts';
import { bankMessages } from './testing/index.ts';

/** Runs every fixture message through `stages` and collects what reaches the sink. */
const collect = async <Out>(
  stages: (source: Stream.Stream<ReturnType<typeof bankMessages>[number]>) => Stream.Stream<Out>,
): Promise<Out[]> => {
  const out: Out[] = [];
  await EffectEx.runPromise(
    stages(Stream.fromIterable(bankMessages())).pipe(
      Pipeline.run({ sink: (item: Out) => Effect.sync(() => void out.push(item)) }),
    ),
  );
  return out;
};

describe('BankStage', () => {
  test('classifies every message with a body and parses the transaction mail', async ({ expect }) => {
    const parsed = await collect((source) => source.pipe(BankStage.classify, BankStage.parse));
    expect(parsed).toHaveLength(bankMessages().length);
    const categories = new Set(parsed.map(({ category }) => category));
    expect([...categories].sort()).toEqual(['marketing', 'other', 'security', 'statement', 'transaction']);
    expect(parsed.filter(BankStage.isUnparsed)).toEqual([]);
    const kinds = new Set(parsed.flatMap(({ notification }) => (notification ? [notification.kind] : [])));
    expect([...kinds].sort()).toEqual(['deposit', 'payment', 'refund', 'transfer', 'withdrawal']);
  });

  test('transfersOnly keeps bank transfers in and out, and drops retail', async ({ expect }) => {
    const transactions = await collect((source) =>
      source.pipe(BankStage.classify, BankStage.parse, BankStage.transfersOnly, BankStage.toTransactionInput),
    );
    expect(transactions.length).toBeGreaterThan(0);
    for (const { transaction } of transactions) {
      expect(['deposit', 'transfer']).toContain(transaction.kind);
      expect(transaction.kind === 'deposit' ? transaction.amount > 0 : transaction.amount < 0).toBe(true);
    }
    // Each is keyed by its message's provider id, so a re-import adds nothing.
    const ids = transactions.map(({ transaction }) => transaction.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('ing-002');
  });

  test('byAccount records each account once', async ({ expect }) => {
    const transfers = await collect((source) =>
      source.pipe(BankStage.classify, BankStage.parse, BankStage.transfersOnly, BankStage.toTransactionInput),
    );
    const groups = await collect((source) =>
      source.pipe(
        BankStage.classify,
        BankStage.parse,
        BankStage.transfersOnly,
        BankStage.toTransactionInput,
        BankStage.byAccount(),
      ),
    );
    const names = groups.map(({ account }) => `${account.institution}|${account.number ?? account.name}`);
    expect(new Set(names).size).toBe(names.length);
    expect(groups.flatMap(({ transactions }) => transactions)).toHaveLength(transfers.length);
  });
});
