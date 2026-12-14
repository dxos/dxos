//
// Copyright 2026 DXOS.org
//

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { EthereumOperation } from '#types';

import { ETHEREUM_SKILL_KEY } from '../constants.ts';

const make = () =>
  Skill.make({
    key: ETHEREUM_SKILL_KEY,
    name: 'Ethereum',
    description:
      "Track the user's Ethereum addresses in their finance portfolio: ether and ERC-20 balances and transaction history.",
    tools: Skill.toolDefinitions({
      operations: [EthereumOperation.AddAccount, EthereumOperation.SyncAccounts],
    }),
    instructions: Template.make({
      source: trim`
        An Ethereum account is a watch-only finance Account (kind "crypto", chain "ethereum") in a portfolio, holding one
        or more public 0x addresses. Never ask for or accept a private key or seed phrase; addresses are all you need.
        ENS names are not resolved: ask for the 0x address.
        Use AddAccount with the portfolio and the addresses the user gives, then SyncAccounts with the same portfolio to
        read the balances and history from a block explorer. SyncAccounts can take a minute for an address with a long
        history; run it once, never in a loop. Without an explorer connection the explorer allows 10 requests an hour, four
        per address, so a rate-limit failure means waiting an hour or adding a connection with an API key. A daily background sync keeps the accounts current afterwards.
        Received and sent ether and ERC-20 tokens are recorded as deposit and withdrawal transactions on the ETH
        instrument or the token's instrument, with the signed amount in quantity and no cash amount; gas fees paid by
        the account are fee transactions in ETH. Transfers between addresses of the same account count only their fee.
        Each holding is an open lot valued at the cached price of its symbol. For portfolio totals and holdings use the
        finance skill.
      `,
    }),
    agentCanEnable: true,
  });

const skill: Skill.Definition = {
  key: ETHEREUM_SKILL_KEY,
  make,
};

export const EthereumSkill = skill;
