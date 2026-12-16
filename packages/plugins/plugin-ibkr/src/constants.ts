//
// Copyright 2026 DXOS.org
//

/** Matches `AccessToken.source` for Interactive Brokers credentials. */
export const IBKR_SOURCE = 'interactivebrokers.com';

/** `Finance.Account.institution` of the accounts this connector creates. */
export const IBKR_INSTITUTION = 'Interactive Brokers';

/** Connector id matching the `ConnectorEntry.id` contributed by this plugin, and `Finance.Portfolio.connector`. */
export const IBKR_CONNECTOR_ID = 'ibkr';

/** Skill registry key. */
export const IBKR_SKILL_KEY = 'org.dxos.skill.ibkr';

/**
 * Flex Web Service base URL (SendRequest / GetStatement are suffixes).
 * Using ndcdyn directly avoids a 302 redirect from www that the CORS proxy does not follow server-side.
 */
export const FLEX_BASE_URL = 'https://ndcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService';

/** Cron for the daily sync: 06:00 UTC, after IBKR end-of-day processing. */
export const IBKR_SYNC_CRON = '0 6 * * *';

/** Variant (and surface literal) of the companion listing a portfolio's stored reports. */
export const REPORTS_COMPANION = 'ibkr-reports';

/** Id of the create-object entry for a portfolio this connector syncs (also its translation namespace). */
export const IBKR_PORTFOLIO_ENTRY = 'org.dxos.plugin.ibkr.portfolio';
