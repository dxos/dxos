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
  FinanceOperation.MoveAccount,
  FinanceOperation.RemoveOrphanedRows,
  FinanceOperation.MergePortfolio,
  FinanceOperation.MergeInstruments,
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
           - Securities transferred in or out with no cash (to another broker, between the user's own accounts): one row on
             each side, amount 0, with symbol and signed quantity — kind withdrawal, negative quantity, on the account they
             leave; kind deposit, positive quantity and price = cost basis per share, on the account they arrive at. Never
             leave the position open at the sending broker, and never use transfer, which is for cash between own accounts.
        3. Call AddTransactions once with the account and all rows. Pass the portfolio when the user names one or one is in context.
        4. Report how many were added and how many were already recorded; list any row you could not read, and pass on any warning.
        Never invent rows or amounts. Skip summary and subtotal lines.

        # Accounts
        AddTransactions finds the account before it makes one: by its number (spaces and dashes ignored), else by institution
        and name (case, punctuation and a parenthetical suffix ignored). A match gains the fields it lacked and is
        never forked; a masked number (****1234) does not match a full one. Give the same institution, name and number
        every time. Rows sent with no account go to the portfolio's "Unassigned" account.
        Use MoveAccount to put an account under another portfolio: its transactions, valuations and lots go with it, and a
        connector keeps syncing it there. Never recreate an account to move it.
        Use MergePortfolio to fold a whole portfolio into another: it moves every account, hands over a connector's
        binding and raw reports, and deletes the emptied portfolio. Do not move the accounts and delete it by hand.

        # What to record
        - Activity (a trade, payment, dividend, fee, transfer) is a Transaction.
        - A balance or position a statement states is evidence, not activity: a stated account balance is a Valuation
          (date, currency, total, optionally cash and securities; source "reported"), a stated holding is a Lot under
          its account (instrument, quantity, cost basis). Never turn a stated balance into a deposit.
        - Never store a computed value as a Valuation. Code that must sets source to "computed", so it never outranks evidence.

        # Portfolios
        Use GetPortfolioSummary for a portfolio's value, holdings and allocation. \`total\` is every account's value in
        the base currency, \`invested\` the holdings and \`cash\` the cash; a holding's \`value\` is in its own currency
        and \`baseValue\` in the base currency. An account with Lots shows them; one without shows what its trades imply.
        A portfolio only groups accounts and names the base currency. Each account owns a feed (\`account.feed\`) with its
        Transactions and Valuations, and its Lots are its children; a query over the space does not search feeds. In code,
        read one account with
        \`Feed.query(yield* Database.load(account.feed), Filter.type('org.dxos.type.finance.transaction')).run\`,
        and a portfolio by doing that for each Account that is its child.
        Feed rows can be changed: correct a row with \`Obj.update\`, delete one with \`Feed.remove(feed, [row])\`, never
        \`Database.remove\`. Add rows with AddTransactions, which skips the ones already recorded.
        Rows of a deleted account count in no total; GetPortfolioSummary reports how many there are. Call
        RemoveOrphanedRows only when the user asks to delete them.

        # Instruments
        Use MaterializeInstrument to find or create an Instrument: key { source: "ticker/{EXCHANGE}", id: "{SYMBOL}" } when the exchange is known.
        Prices are looked up from an instrument's symbol, exchange and assetClass: set the exchange of a listing outside
        the US, and assetClass "crypto" for a coin (symbol BTC, ETH); without them the wrong quote or none is found.
        Use GetInstrumentFundamentals for filing-based fundamentals; pass a price for market cap, P/E and P/B.

        # Price history
        Use RefreshPriceHistory to cache daily closes for every instrument the space holds; a rerun fetches only days not
        cached yet, so it is safe to call daily. Each instrument owns a feed (\`instrument.feed\`) of its closes:
        Observations of kind price with date, values.close and labels.currency. Read them there rather than calling
        GetPriceHistory per instrument and day. A currency pair is an Instrument too (assetClass "fx", symbol PLNUSD=X,
        one PLN in USD), with its rates in its own feed; it is never a holding.
        The portfolio dashboard and GetPortfolioSummary value every day from the ledger at the cached closes and FX
        rates, so there is nothing to recompute or store after a refresh.
      `,
    }),
    agentCanEnable: true,
  });
