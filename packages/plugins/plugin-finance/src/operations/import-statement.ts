//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Query } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import { type StatementRow, parseStatement } from '../import/csv.ts';
import * as Ledger from '../ledger/Ledger.ts';
import { recordTransactions } from './record-transactions.ts';

/** Institution recorded on an account a statement creates, since a CSV names no institution. */
const STATEMENT_INSTITUTION = 'Imported statement';

/** The portfolio's account of that name, whatever created it, else one keyed by the name alone. */
const accountNamed = Effect.fn(function* (name: string, portfolio: Finance.Portfolio) {
  const children = yield* Database.query(
    Query.select(Filter.and(Filter.type(Finance.Account), Filter.childOf(portfolio, { transitive: false }))),
  ).run;
  const match = children.find((account) => account.name.trim().toLowerCase() === name.trim().toLowerCase());
  return match ?? (yield* Ledger.findOrCreateAccount({ name, institution: STATEMENT_INSTITUTION }, portfolio));
});

const handler: Operation.WithHandler<typeof FinanceOperation.ImportStatement> = FinanceOperation.ImportStatement.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, account: accountName, content }) {
      const portfolio = yield* Database.load(portfolioRef);
      yield* Ledger.migratePortfolio(portfolio);
      const { rows, errors } = parseStatement(content);
      const currency = portfolio.baseCurrency ?? 'USD';

      // Rows group by account so each batch is keyed under its own account.
      const groups = new Map<string, StatementRow[]>();
      for (const row of rows) {
        const name = accountName ?? row.account ?? '';
        groups.set(name, [...(groups.get(name) ?? []), row]);
      }

      let added = 0;
      for (const [name, group] of groups) {
        // Every row lives in an account's feed, so rows that name no account go to the unassigned one.
        const account = name ? yield* accountNamed(name, portfolio) : yield* Ledger.unassignedAccount(portfolio);
        added += yield* recordTransactions({
          account,
          // One source for every file: row ids hash the row's content, so a renamed copy of a file dedupes too.
          source: STATEMENT_SOURCE,
          transactions: group.map(({ line: _line, account: _account, currency: rowCurrency, ...row }) => ({
            ...row,
            currency: rowCurrency ?? currency,
          })),
        });
      }
      return { added, skipped: rows.length - added, errors };
    }),
  ),
  Operation.opaqueHandler,
);

/** Foreign-key source of imported statement rows. */
const STATEMENT_SOURCE = 'statement.csv';

export default handler;
