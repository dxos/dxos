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
import { GMAIL_SOURCE, type ImportOptions, type Stage, TRANSFER_KINDS, importBankNotifications } from './pipeline.ts';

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
      scanned: 35,
      matched: 26,
      added: 26,
      skipped: 0,
      unparsed: [],
    });
    expect(
      Object.fromEntries(
        ['statement', 'security', 'marketing', 'other', 'transaction'].map((category) => [
          category,
          first.messages.filter((message) => message.category === category).length,
        ]),
      ),
    ).toEqual({ statement: 2, security: 2, marketing: 3, other: 2, transaction: 26 });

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
      'eb-008',
      'eb-009',
      'ing-001',
      'ing-002',
      'mb-001',
      'mb-002',
      'mb-004',
      'mbank-001',
      'mbank-002',
      'mbank-003',
      'pko-001',
      'pko-002',
      'pko-003',
      'rev-001',
      'rev-002',
      'rev-003',
      'rev-004',
      'rev-005',
      'rev-006',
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
      'eb-008': 'deposit 75 USD',
      'eb-009': 'payment -42.17 USD',
      'ing-001': 'payment -45.9 PLN',
      'ing-002': 'deposit 1250 PLN',
      'mb-001': 'payment -1234.56 EUR',
      'mb-002': 'deposit 850 EUR',
      'mb-004': 'payment -23.9 EUR',
      'mbank-001': 'payment -89.99 PLN',
      'mbank-002': 'transfer -350 PLN',
      'mbank-003': 'refund 49 PLN',
      'pko-001': 'payment -1234.56 PLN',
      'pko-002': 'deposit 4500 PLN',
      'pko-003': 'withdrawal -200 PLN',
      'rev-001': 'payment -12.5 EUR',
      'rev-002': 'deposit 250 PLN',
      'rev-003': 'withdrawal -100 GBP',
      'rev-004': 'refund 18.4 USD',
      'rev-005': 'transfer -1250 CHF',
      'rev-006': 'payment -23.4 EUR',
    });

    const accounts = await db.query(Filter.type(Finance.Account)).run();
    expect(accounts.map(({ name, kind, number }) => `${name} | ${kind} | ${number}`).sort()).toEqual([
      'Example Bank Card 4821 | credit-card | •••• 4821',
      'Example Bank Checking 0937 | checking | •••• 0937',
      'Example Bank Checking | checking | undefined',
      'ING Checking 3366 | checking | •••• 3366',
      'ING Checking 9921 | checking | •••• 9921',
      'Muster Bank Checking 3000 | checking | •••• 3000',
      'PKO BP Checking 4417 | checking | •••• 4417',
      'PKO BP Checking 7788 | checking | •••• 7788',
      'Revolut Checking 9012 | checking | •••• 9012',
      'Revolut Checking | checking | undefined',
      'Sample Credit Union Card 5512 | credit-card | •••• 5512',
      'mBank Checking 4410 | checking | •••• 4410',
      'mBank Checking 5521 | checking | •••• 5521',
    ]);
    expect(accounts.every((account) => Obj.getParent(account) === portfolio)).toBe(true);
    const payment = byMessage['eb-009'];
    expect(payment.account?.target?.name).toBe('Example Bank Card 4821');
    expect(payment.counterparty).toBe('BLUE BOTTLE COFFEE');

    // A second run finds every transaction already recorded and creates no new accounts.
    const second = await run();
    expect(second).toMatchObject({ scanned: 35, matched: 26, added: 0, skipped: 26 });
    expect(await db.query(Filter.type(Finance.Account)).run()).toHaveLength(13);
  });

  test('keeps only bank transfers in and out when asked', async ({ expect }) => {
    const { db } = await builder.createDatabase({
      types: [Feed.Feed, Finance.Portfolio, Finance.Account, Finance.Transaction, Finance.Instrument],
    });
    const portfolio = db.add(Finance.makePortfolio({ name: 'Bank' }));
    await db.flush();
    const summary = await EffectEx.runAndForwardErrors(
      importBankNotifications({ query: BANK_QUERY, portfolio, kinds: TRANSFER_KINDS }).pipe(
        Effect.provide(Layer.merge(Database.layer(db), Gmail.Api.mock(bankMailDataset))),
      ),
    );
    const kept = summary.messages.flatMap(({ notification }) => (notification ? [notification.kind] : []));
    expect(kept.length).toBeGreaterThan(0);
    expect(new Set(kept)).toEqual(new Set(['deposit', 'transfer']));
    expect(summary.filtered).toBeGreaterThan(0);
    expect(summary.matched + summary.filtered).toBe(26);
    expect(summary.added).toBe(summary.matched);
    expect(summary.messages.filter(({ filtered }) => filtered === 'payment').length).toBeGreaterThan(0);
  });
});
