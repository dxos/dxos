//
// Copyright 2026 DXOS.org
//

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { IbkrOperation } from '#types';

import { IBKR_CONNECTOR_ID, IBKR_SKILL_KEY, IBKR_SOURCE } from '../constants.ts';

const make = () =>
  Skill.make({
    key: IBKR_SKILL_KEY,
    name: 'Interactive Brokers',
    description:
      "Answer questions about the user's Interactive Brokers portfolio, and keep it synced into their finance portfolio.",
    tools: Skill.toolDefinitions({
      operations: [
        IbkrOperation.GetPortfolio,
        IbkrOperation.GetTrades,
        IbkrOperation.SyncPortfolioReport,
        IbkrOperation.MaterializeReport,
      ],
    }),
    instructions: Template.make({
      source: trim`
        You can read the user's Interactive Brokers accounts. Each Interactive Brokers portfolio is a finance Portfolio
        with connector "ibkr"; a once-a-day background sync stores a Flex report in that portfolio's own feed and updates
        its accounts, lots, transactions and valuations.
        Use GetPortfolio for the latest open positions and cash balances, and GetTrades for the last week of trades.
        Pass the portfolio when the user has several; omitted, the first Interactive Brokers portfolio is read.
        Each result includes fetchedAt — the time the data was synced from IBKR; relay it so the user knows how fresh the data is.
        Every row carries its accountId, so answers can be split by account.
        If a result is empty (no sync has run yet), or the user explicitly asks to refresh, run SyncPortfolioReport with the portfolio. It calls IBKR directly, can take up to a minute, and is rate-limited — run it at most once and never in a loop.
        Use MaterializeReport only to rebuild the portfolio's lots, transactions and valuations from a report already stored; it never calls IBKR.

        What must exist before a sync works:
        - A connection. The user creates it under Settings → Connections → Interactive Brokers, entering the Flex Web Service token and the Flex query id. It is stored as an AccessToken with source "${IBKR_SOURCE}", the token in \`token\` and the query id in \`account\`, behind a Connection with connectorId "${IBKR_CONNECTOR_ID}". Never create or edit these objects yourself and never ask for the token in chat: if sync says the connection is missing the token or query id, send the user to that settings page.
        - A portfolio with \`connector: "${IBKR_CONNECTOR_ID}"\` (the "Interactive Brokers" entry in the create dialog). Only such a portfolio is found when you omit the portfolio, and only it has the Sync, Import and Daily sync controls.
        - An Activity Flex Query, configured by the user in IBKR (Performance & Reports → Flex Queries), that delivers XML. A query set to CSV or text fails with an error saying so: the fix is Format: XML in the query's Delivery Configuration, not a retry.
        The report is read by section, and a section the query leaves out is silently absent from the result:
        - Open Positions: Symbol, Quantity, Mark Price, Position Value, Cost Basis Price, Cost Basis Money, Unrealized P/L; Open Date/Time marks tax lots (without it there are positions but no lots).
        - Trades: Symbol, Buy/Sell, Quantity, Trade Price, Trade Date, IB Commission, Transaction ID. Closed lots (realized gains) need the Trades "Closed Lots" detail.
        - Cash Report: Currency, Ending Cash.
        - Cash Transactions: Type, Date/Time, Amount, Currency, Symbol, Transaction ID. This is the only source of dividends, withholding tax, interest, fees, deposits and withdrawals: the Trades section carries buys and sells and nothing else, so without Cash Transactions the ledger has trades only and income, tax and contributions computed from it are wrong. Say so rather than report zero dividends.
        - Transfers: Symbol, Date, Type, Direction, Quantity, Transfer Price, Position Amount, Transaction ID. The only source of positions moved in from or out to another broker (ACATS, FOP): each becomes a zero-cash deposit or withdrawal of its shares. Without it the ledger does not know those shares, though Open Positions and NAV still show them.
        - Net Asset Value (NAV) in Base: Report Date, Cash, Stock, Total, for a daily valuation history; without it each account gets one valuation, at the statement's end date.
        - Account Information: Currency (the base currency).
        Account ID, Conid, ISIN, Listing Exchange, Asset Class, Currency and FX Rate To Base on each row identify the account and instrument.

        Sync failures and what to do:
        - "timed out while still generating; try again in about a minute" (or "SendRequest failed" with code 1001 or 1019), common on a query's first run, is normal. Wait about a minute and run SyncPortfolioReport once more; if that fails too, stop and tell the user.
        - A rate-limit error (codes 1018, 1025): stop. IBKR allows a token 1 request per second and 10 per minute, and locks the token after repeated failures (1025); every further attempt extends the lockout. This is why sync runs at most once and never in a loop.
        - Any other error: report its message to the user; do not retry.

        Amounts are in each row's own currency, as indicated by its currency field; fxRateToBase converts them to the account's base currency.
        Trade quantities are signed as IBKR reports them (negative for sells) and commissions are negative when charged.
        Data is an end-of-day snapshot, not a live quote stream.
        For holdings across all of the user's accounts and instrument research, use the finance skill.
      `,
    }),
    agentCanEnable: true,
  });

const skill: Skill.Definition = {
  key: IBKR_SKILL_KEY,
  make,
};

export const IbkrSkill = skill;
