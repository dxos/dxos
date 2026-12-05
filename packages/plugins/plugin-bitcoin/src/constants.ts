//
// Copyright 2026 DXOS.org
//

import { DXN } from '@dxos/echo';

import { BitcoinNamespace } from './namespace.ts';

/** `Finance.Account.chain` of the accounts this plugin syncs, and the foreign-key source of what it records. */
export const BITCOIN_CHAIN = 'bitcoin';

/** `Finance.Account.institution` of the accounts this plugin creates. */
export const BITCOIN_INSTITUTION = 'Bitcoin';

/** Keyless public Esplora API; mempool.space (`https://mempool.space/api`) or a self-hosted Esplora answer the same. */
export const DEFAULT_ESPLORA_URL = 'https://blockstream.info/api';

/** Yahoo Finance's symbol for bitcoin in dollars, which plugin-finance's price cache quotes. */
export const BTC_SYMBOL = 'BTC-USD';

/** The currency bitcoin is quoted in. */
export const BTC_QUOTE_CURRENCY = 'USD';

/** Satoshis per bitcoin. */
export const SATS_PER_BTC = 100_000_000;

/** Skill registry key. */
export const BITCOIN_SKILL_KEY = 'org.dxos.skill.bitcoin';

/** Cron for the daily sync: 06:30 UTC. */
export const BITCOIN_SYNC_CRON = '30 6 * * *';

/** The dialog that adds a Bitcoin account to a portfolio. */
export const ADD_ACCOUNT_DIALOG = DXN.make(`${BitcoinNamespace.key}.addAccountDialog`);
