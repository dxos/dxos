//
// Copyright 2026 DXOS.org
//

import { type CompanyOperation } from '#types';

import { COMPANY_AAPL } from './fixtures/company-aapl.ts';

export type CompanyFixture = {
  readonly financials: CompanyOperation.CompanyFinancials;
  readonly prices: {
    readonly currency?: string;
    readonly prices: readonly CompanyOperation.PricePoint[];
    readonly source: string;
  };
};

/** Apple's last ten fiscal years from SEC EDGAR company facts and five years of weekly Yahoo closes, as fetched once. */
export const companyFixture = (): CompanyFixture => COMPANY_AAPL;
