//
// Copyright 2026 DXOS.org
//

/** SEC EDGAR endpoints and fair-access User-Agent (no API key required). */
export const SEC_COMPANY_TICKERS_URL = 'https://www.sec.gov/files/company_tickers.json';
export const SEC_COMPANY_FACTS_URL = (cik: string): string =>
  `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`;
export const SEC_EDGAR_USER_AGENT = 'DXOS Composer (contact@dxos.org)';

/**
 * The research pipeline's EDGAR user agent: fair access refuses one without a contact address, and this is the DXOS
 * project's public contact, not a person's.
 */
export const SEC_RESEARCH_USER_AGENT = 'dxos-finance-research contact@dxos.org';
