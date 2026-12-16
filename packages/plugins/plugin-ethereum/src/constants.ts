//
// Copyright 2026 DXOS.org
//

import { DXN } from '@dxos/echo';

import { EthereumNamespace } from './namespace.ts';

/** `Finance.Account.chain` of the accounts this plugin syncs, and the foreign-key source of what it records. */
export const ETHEREUM_CHAIN = 'ethereum';

/** `Finance.Account.institution` of the accounts this plugin creates. */
export const ETHEREUM_INSTITUTION = 'Ethereum';

/**
 * Keyless Blockscout endpoint of the Etherscan-compatible API. Etherscan itself (`https://api.etherscan.io/v2/api?chainid=1`
 * with a key) answers the same, set through the explorer connection.
 */
export const DEFAULT_EXPLORER_URL = 'https://eth.blockscout.com/api';

/** Credential service of the optional explorer connection: its account holds the API URL, its token the API key. */
export const EXPLORER_SOURCE = 'ethereum-explorer';

/** Connector id of the explorer connection. */
export const EXPLORER_CONNECTOR_ID = 'ethereum-explorer';

/** The asset's own symbol; the price provider maps a crypto instrument to its dollar pair (`ETH-USD`). */
export const ETH_SYMBOL = 'ETH';

/** Shared foreign-key source for a crypto asset by symbol, so every chain plugin resolves one instrument per asset. */
export const CRYPTO_KEY_SOURCE = 'crypto';

/** The currency crypto assets are quoted in. */
export const QUOTE_CURRENCY = 'USD';

/** Decimals of ether (wei per ether is 10^18). */
export const ETH_DECIMALS = 18;

/** Skill registry key. */
export const ETHEREUM_SKILL_KEY = 'org.dxos.skill.ethereum';

/** Cron for the daily sync: 06:45 UTC, a quarter hour after plugin-bitcoin's so the two never run together. */
export const ETHEREUM_SYNC_CRON = '45 6 * * *';

/** The dialog that adds an Ethereum account to a portfolio. */
export const ADD_ACCOUNT_DIALOG = DXN.make(`${EthereumNamespace.key}.addAccountDialog`);
