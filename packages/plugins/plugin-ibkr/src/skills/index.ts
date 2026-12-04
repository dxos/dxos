//
// Copyright 2026 DXOS.org
//

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { IbkrOperation } from '#types';

import { IBKR_SKILL_KEY } from '../constants.ts';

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
