//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, Feed, Filter, Obj } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Ledger from '@dxos/plugin-finance/Ledger';
import * as Gmail from '@dxos/plugin-google/Gmail';

import { BANK_QUERY, bankMailDataset } from './fixtures.ts';
import { GMAIL_SOURCE, type ImportOptions, type Stage, importBankNotifications } from './pipeline.ts';

describe('importBankNotifications', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('records the transaction notifications once, under one account per card or account', async ({ expect }) => {
    const { db } = await builder.createDatabase({
      types: [Feed.Feed, Finance.Portfolio, Finance.Account, Finance.Transaction, Finance.Instrument],
    });
    const portfolio = db.add(Finance.makePortfolio({ name: 'Bank' }));
    await db.flush();

    const run = (options: Omit<ImportOptions, 'query'> = {}) =>
      EffectEx.runAndForwardErrors(
        importBankNotifications({ query: BANK_QUERY, portfolio, ...options }).pipe(
          Effect.provide(Layer.merge(Database.layer(db), Gmail.Api.mock(bankMailDataset))),
        ),
      );

    const stages: Stage[] = [];
    const first = await run({ onProgress: (stage) => stages.push(stage) });
    expect(stages).toEqual(['scanned', 'classified', 'parsed', 'written']);
    expect(first).toMatchObject({
      scanned: 18,
      matched: 11,
      added: 11,
      skipped: 0,
      unparsed: ['Zelle payment received'],
    });
    expect(
      Object.fromEntries(
        ['statement', 'security', 'marketing', 'other', 'transaction'].map((category) => [
          category,
          first.messages.filter((message) => message.category === category).length,
        ]),
      ),
    ).toEqual({ statement: 1, security: 1, marketing: 2, other: 2, transaction: 12 });

    const feed = await portfolio.feed.load();
    const transactions = await EffectEx.runAndForwardErrors(
      Ledger.items(feed, Finance.Transaction).pipe(Effect.provide(Database.layer(db))),
    );
    const byMessage = Object.fromEntries(
      transactions.flatMap((transaction) => {
        const id = Obj.getMeta(transaction).keys.find((key) => key.source === GMAIL_SOURCE)?.id;
        return id ? [[id, transaction] as const] : [];
      }),
    );
    expect(Object.keys(byMessage).sort()).toEqual([
      'cu-001',
      'cu-002',
      'cu-004',
      'eb-001',
      'eb-003',
      'eb-005',
      'eb-006',
      'eb-009',
      'mb-001',
      'mb-002',
      'mb-004',
    ]);
    expect(
      Object.fromEntries(
        Object.entries(byMessage).map(([id, { kind, amount, currency }]) => [id, `${kind} ${amount} ${currency}`]),
      ),
    ).toEqual({
      'cu-001': 'withdrawal -60 GBP',
      'cu-002': 'refund 45 GBP',
      'cu-004': 'payment -12.5 GBP',
      'eb-001': 'deposit 2450 USD',
      'eb-003': 'transfer -1200 USD',
      'eb-005': 'withdrawal -200 USD',
      'eb-006': 'refund 19.99 USD',
      'eb-009': 'payment -42.17 USD',
      'mb-001': 'payment -1234.56 EUR',
      'mb-002': 'deposit 850 EUR',
      'mb-004': 'payment -23.9 EUR',
    });

    const accounts = await db.query(Filter.type(Finance.Account)).run();
    expect(accounts.map(({ name, kind, number }) => `${name} | ${kind} | ${number}`).sort()).toEqual([
      'Example Bank Card 4821 | credit-card | •••• 4821',
      'Example Bank Checking 0937 | checking | •••• 0937',
      'Muster Bank Checking 3000 | checking | •••• 3000',
      'Sample Credit Union Card 5512 | credit-card | •••• 5512',
    ]);
    expect(accounts.every((account) => Obj.getParent(account) === portfolio)).toBe(true);
    const payment = byMessage['eb-009'];
    expect(payment.account?.target?.name).toBe('Example Bank Card 4821');
    expect(payment.counterparty).toBe('BLUE BOTTLE COFFEE');

    // A second run finds every transaction already recorded and creates no new accounts.
    const second = await run();
    expect(second).toMatchObject({ scanned: 18, matched: 11, added: 0, skipped: 11 });
    expect(await db.query(Filter.type(Finance.Account)).run()).toHaveLength(4);
  });
});
