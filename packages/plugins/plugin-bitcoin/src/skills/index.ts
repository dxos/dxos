//
// Copyright 2026 DXOS.org
//

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { BitcoinOperation } from '#types';

import { BITCOIN_SKILL_KEY } from '../constants.ts';

const make = () =>
  Skill.make({
    key: BITCOIN_SKILL_KEY,
    name: 'Bitcoin',
    description: "Track the user's Bitcoin addresses in their finance portfolio: balances and transaction history.",
    tools: Skill.toolDefinitions({
      operations: [BitcoinOperation.AddAccount, BitcoinOperation.SyncAccounts],
    }),
    instructions: Template.make({
      source: trim`
        A Bitcoin account is a watch-only finance Account (kind "crypto", chain "bitcoin") in a portfolio, holding one or
        more public addresses or a wallet's extended public key (xpub, ypub, zpub), which stands for every address the
        wallet has used. Never ask for or accept a private key or seed phrase; public addresses and keys are all you need.
        Use AddAccount with the portfolio and the addresses the user gives, then SyncAccounts with the same portfolio to
        read the balances and history from the public chain. SyncAccounts can take a minute for an address with a long
        history; run it once, never in a loop. A daily background sync keeps the accounts current afterwards.
        Received and sent bitcoin are recorded as deposit and withdrawal transactions on the BTC instrument, with
        the signed amount of bitcoin in quantity and no cash amount; network fees the account paid are fee transactions.
        Transfers between addresses of the same account count only their fee. The balance is an open lot valued at the
        cached BTC price. For portfolio totals and holdings use the finance skill.
      `,
    }),
    agentCanEnable: true,
  });

const skill: Skill.Definition = {
  key: BITCOIN_SKILL_KEY,
  make,
};

export const BitcoinSkill = skill;
