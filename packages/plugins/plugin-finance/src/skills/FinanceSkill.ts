//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { FinanceOperation } from '#types';

/** Registry key of the finance skill. */
export const key = 'org.dxos.skill.finance';

// Carried on the definition so a host that serves it over MCP can map its tool ids back to
// operations without the plugin being activated.
export const operations: readonly Operation.Definition.Any[] = [
  FinanceOperation.AddTransactions,
  FinanceOperation.GetPortfolioSummary,
  FinanceOperation.MaterializeInstrument,
  FinanceOperation.GetInstrumentFundamentals,
  FinanceOperation.RefreshPriceHistory,
];

export const make = () =>
  Skill.make({
    key,
    name: 'Finance',
    description:
      'Record transactions read from broker statements, bank notifications and receipts; summarize portfolios; research instruments.',
    tools: Skill.toolDefinitions({
      operations: [...operations],
    }),
    instructions: Template.make({
      source: trim`
        You keep the user's financial records: portfolios, accounts, instruments and transactions.

        # Recording transactions from a document
        When the user gives you a broker statement, trade confirmation, bank statement or notification (often a PDF):
        1. Read the whole document. Identify the institution, the account (name and number as printed; keep masking such as ****1234) and its currency.
        2. Extract every transaction row: trades, dividends, interest, fees, taxes, deposits, withdrawals, card payments.
           - kind: buy, sell, dividend, interest, fee, tax, deposit, withdrawal, transfer, payment, refund or other.
           - date: ISO YYYY-MM-DD.
           - amount: the signed cash effect in the row's currency — negative for money leaving the account (buys, fees, taxes, withdrawals, payments), positive for money arriving (sells, dividends, interest, deposits, refunds).
           - For trades also symbol, quantity (positive), price per share and commission (positive).
           - counterparty: the merchant or payee for payments; description: the row's text.
           - id: the document's own reference for the row (trade id, confirmation number) when it prints one.
           - Corporate actions that move shares but no cash (a stock split, the share leg of a merger or spin-off): kind other, amount 0,
             symbol, and quantity = the shares added (negative for shares removed). A 20-for-1 split of 1 share adds 19.
           - Shares moved between the user's own accounts or broker entities with no cash: kind other, amount 0, signed quantity
             per account — never transfer, which is for cash between own accounts.
        3. Call AddTransactions once with the account and all rows. Pass the portfolio when the user names one or one is in context.
        4. Report how many were added and how many were already recorded; list any row you could not read.
        Never invent rows or amounts. Skip summary and subtotal lines.

        # Portfolios
        Use GetPortfolioSummary for a portfolio's value, holdings and allocation; amounts are in its base currency.
        A portfolio's transactions are items of its feed (\`portfolio.feed\`), which a query over the space does not search:
        a space-wide query of transactions misses them. In code, count or read them from the feed:
        \`Feed.query(yield* Database.load(portfolio.feed), Filter.type('org.dxos.type.finance.transaction')).run\`.

        # Instruments
        Use MaterializeInstrument to find or create an Instrument: key { source: "ticker/{EXCHANGE}", id: "{SYMBOL}" } when the exchange is known.
        Use GetInstrumentFundamentals for filing-based fundamentals; pass a price for market cap, P/E and P/B.

        # Price history
        Use RefreshPriceHistory to cache daily closes for every instrument the space holds; a rerun fetches only days not
        cached yet, so it is safe to call daily. The closes are Observations (kind price, symbol, date, values.close,
        labels.currency) in the space feed of kind org.dxos.plugin.finance.feed/price-history. Read them there rather than
        calling GetPriceHistory per instrument and day.
        The portfolio dashboard and GetPortfolioSummary value every day from the ledger at the cached closes and FX
        rates. Never write Valuation rows to record computed values: a Valuation records a balance a statement reports.
        Code that must store a computed value sets the Valuation's source to "computed", so it never outranks evidence.
      `,
    }),
    agentCanEnable: true,
  });
