//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, expect, test } from 'vitest';

import { Obj } from '@dxos/echo';

import {
  type FilingEntry,
  collectFilings,
  parseFilingFeed,
  parseForm4,
  parseInfoTable,
  shareHoldings,
  tickerForIssuer,
} from './edgar.ts';

const FILING_FEED = `<?xml version="1.0" encoding="ISO-8859-1" ?>
<feed xmlns="http://www.w3.org/2005/Atom">
<entry>
  <category label="form type" scheme="https://www.sec.gov/" term="8-K" />
  <content type="text/xml">
    <accession-number>0001045810-26-000082</accession-number>
    <filing-date>2026-11-12</filing-date>
    <filing-href>https://www.sec.gov/Archives/edgar/data/1045810/000104581026000082/0001045810-26-000082-index.htm</filing-href>
    <filing-type>8-K</filing-type>
    <form-name>Current report</form-name>
    <items-desc>items 5.02 and 9.01</items-desc>
  </content>
</entry>
</feed>`;

const FORM_4 = `<?xml version="1.0"?>
<ownershipDocument>
  <issuer><issuerCik>0001045810</issuerCik><issuerName>NVIDIA CORP</issuerName><issuerTradingSymbol>NVDA</issuerTradingSymbol></issuer>
  <reportingOwner>
    <reportingOwnerId><rptOwnerCik>0001197647</rptOwnerCik><rptOwnerName>COXE TENCH</rptOwnerName></reportingOwnerId>
    <reportingOwnerRelationship><isDirector>1</isDirector><isOfficer>0</isOfficer></reportingOwnerRelationship>
  </reportingOwner>
  <nonDerivativeTable>
    <nonDerivativeTransaction>
      <transactionDate><value>2026-11-04</value></transactionDate>
      <transactionCoding><transactionCode>S</transactionCode></transactionCoding>
      <transactionAmounts>
        <transactionShares><value>500000</value></transactionShares>
        <transactionPricePerShare><value>182.5</value></transactionPricePerShare>
        <transactionAcquiredDisposedCode><value>D</value></transactionAcquiredDisposedCode>
      </transactionAmounts>
      <postTransactionAmounts><sharesOwnedFollowingTransaction><value>23171360</value></sharesOwnedFollowingTransaction></postTransactionAmounts>
    </nonDerivativeTransaction>
  </nonDerivativeTable>
</ownershipDocument>`;

const INFO_TABLE = `<?xml version="1.0" encoding="UTF-8"?>
<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">
  <infoTable><nameOfIssuer>APPLE INC</nameOfIssuer><cusip>037833100</cusip><value>60000000000</value><shrsOrPrnAmt><sshPrnamt>280000000</sshPrnamt></shrsOrPrnAmt></infoTable>
  <infoTable><nameOfIssuer>OCCIDENTAL PETE CORP</nameOfIssuer><cusip>674599105</cusip><value>12000000000</value><shrsOrPrnAmt><sshPrnamt>264000000</sshPrnamt></shrsOrPrnAmt></infoTable>
</informationTable>`;

const PREFIXED_INFO_TABLE = `<?xml version="1.0" encoding="UTF-8"?>
<ns1:informationTable xmlns:ns1="http://www.sec.gov/edgar/document/thirteenf/informationtable">
  <ns1:infoTable><ns1:nameOfIssuer>APPLE INC</ns1:nameOfIssuer><ns1:cusip>037833100</ns1:cusip><ns1:value>60000000000</ns1:value><ns1:shrsOrPrnAmt><ns1:sshPrnamt>280000000</ns1:sshPrnamt></ns1:shrsOrPrnAmt></ns1:infoTable>
</ns1:informationTable>`;

const OPTIONS_INFO_TABLE = `<?xml version="1.0" encoding="UTF-8"?>
<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">
  <infoTable><nameOfIssuer>APPLE INC</nameOfIssuer><cusip>037833100</cusip><value>1000</value><shrsOrPrnAmt><sshPrnamt>10</sshPrnamt></shrsOrPrnAmt></infoTable>
  <infoTable><nameOfIssuer>APPLE INC</nameOfIssuer><cusip>037833100</cusip><value>500</value><shrsOrPrnAmt><sshPrnamt>5</sshPrnamt></shrsOrPrnAmt></infoTable>
  <infoTable><nameOfIssuer>APPLE INC</nameOfIssuer><cusip>037833100</cusip><value>9000</value><shrsOrPrnAmt><sshPrnamt>90</sshPrnamt></shrsOrPrnAmt><putCall>Put</putCall></infoTable>
  <infoTable><nameOfIssuer>APPLE INC</nameOfIssuer><cusip>037833100</cusip><value>7000</value><shrsOrPrnAmt><sshPrnamt>70</sshPrnamt></shrsOrPrnAmt><putCall>Call</putCall></infoTable>
</informationTable>`;

const PRN_INFO_TABLE = `<?xml version="1.0" encoding="UTF-8"?>
<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">
  <infoTable><nameOfIssuer>APPLE INC</nameOfIssuer><cusip>037833100</cusip><value>1000</value><shrsOrPrnAmt><sshPrnamt>10</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt></infoTable>
  <infoTable><nameOfIssuer>APPLE INC</nameOfIssuer><cusip>037833100</cusip><value>2000</value><shrsOrPrnAmt><sshPrnamt>2000000</sshPrnamt><sshPrnamtType>PRN</sshPrnamtType></shrsOrPrnAmt></infoTable>
</informationTable>`;

describe('SEC EDGAR', () => {
  test('a company filing feed', () => {
    expect(parseFilingFeed(FILING_FEED)).toEqual([
      {
        accession: '0001045810-26-000082',
        form: '8-K',
        formName: 'Current report',
        filed: '2026-11-12',
        link: 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000082/0001045810-26-000082-index.htm',
        items: 'items 5.02 and 9.01',
      },
    ]);
  });

  test('Form 4: one observation per transaction, keyed by accession', () => {
    const [trade] = parseForm4(FORM_4, { accession: '0001197647-26-000013', link: 'https://www.sec.gov/x' });
    expect(Obj.getMeta(trade).keys).toEqual([{ source: 'sec.gov', id: '0001197647-26-000013#1' }]);
    expect(trade).toMatchObject({
      kind: 'insider-trade',
      symbol: 'NVDA',
      date: '2026-11-04',
      values: { shares: 500000, price: 182.5, sharesAfter: 23171360 },
      labels: { owner: 'COXE TENCH', role: 'director', code: 'S', direction: 'D' },
    });
  });

  test('13F rows and issuer names', () => {
    expect(parseInfoTable(INFO_TABLE).map(({ issuer, shares }) => [issuer, shares])).toEqual([
      ['APPLE INC', 280000000],
      ['OCCIDENTAL PETE CORP', 264000000],
    ]);
    expect(tickerForIssuer('APPLE INC')).toBe('AAPL');
    expect(tickerForIssuer('ALPHABET INC CL A')).toBe('GOOGL');
    expect(tickerForIssuer('BANK AMERICA CORP')).toBe('BAC');
    expect(tickerForIssuer('OCCIDENTAL PETE CORP')).toBeUndefined();
  });

  test('13F rows of a namespace-prefixed information table', () => {
    expect(parseInfoTable(PREFIXED_INFO_TABLE)).toEqual([
      { issuer: 'APPLE INC', cusip: '037833100', value: 60000000000, shares: 280000000 },
    ]);
  });

  test('13F put and call rows are told apart and left out of share holdings', () => {
    const rows = parseInfoTable(OPTIONS_INFO_TABLE);
    expect(rows.map(({ shares, putCall }) => [shares, putCall])).toEqual([
      [10, undefined],
      [5, undefined],
      [90, 'put'],
      [70, 'call'],
    ]);
    expect(shareHoldings(rows)).toEqual([{ issuer: 'APPLE INC', cusip: '037833100', value: 1500, shares: 15 }]);
  });

  test('13F principal-amount rows are not summed as shares', () => {
    const rows = parseInfoTable(PRN_INFO_TABLE);
    expect(rows.map(({ shares, amountType }) => [shares, amountType])).toEqual([
      [10, 'SH'],
      [2000000, 'PRN'],
    ]);
    expect(shareHoldings(rows)).toEqual([
      { issuer: 'APPLE INC', cusip: '037833100', value: 1000, shares: 10, amountType: 'SH' },
    ]);
  });

  test('a filing feed is paged until it reaches past the window', () => {
    const entry = (filed: string, index: number): FilingEntry => ({
      accession: `a-${index}`,
      form: '4',
      filed,
      link: `https://www.sec.gov/${index}`,
    });
    const feed = ['2026-11-10', '2026-11-08', '2026-11-05', '2026-11-01', '2026-10-20', '2026-10-01'].map(entry);
    const starts: number[] = [];
    const filings = Effect.runSync(
      collectFilings(
        (start) =>
          Effect.sync(() => {
            starts.push(start);
            return feed.slice(start, start + 2);
          }),
        '2026-11-01',
        2,
      ),
    );
    expect(filings.map(({ filed }) => filed)).toEqual(['2026-11-10', '2026-11-08', '2026-11-05', '2026-11-01']);
    expect(starts).toEqual([0, 2, 4]);
  });

  test('a short page ends the feed', () => {
    const starts: number[] = [];
    const filings = Effect.runSync(
      collectFilings(
        (start) =>
          Effect.sync(() => {
            starts.push(start);
            return start === 0 ? [{ accession: 'a', form: '4', filed: '2026-11-10', link: 'x' }] : [];
          }),
        '2026-01-01',
        2,
      ),
    );
    expect(filings).toHaveLength(1);
    expect(starts).toEqual([0]);
  });

  test('a long window is paged to its end, however many pages it spans', () => {
    const feed = Array.from({ length: 100 }, (_, index) => ({
      accession: `a-${index}`,
      form: '4',
      filed: '2026-11-10',
      link: `https://www.sec.gov/${index}`,
    }));
    const filings = Effect.runSync(
      collectFilings((start) => Effect.sync(() => feed.slice(start, start + 2)), '2026-01-01', 2),
    );
    expect(filings).toHaveLength(100);
  });

  test('a feed that repeats a page ends instead of paging forever', () => {
    const page: FilingEntry[] = [
      { accession: 'a', form: '4', filed: '2026-11-10', link: 'x' },
      { accession: 'b', form: '4', filed: '2026-11-09', link: 'y' },
    ];
    const starts: number[] = [];
    const filings = Effect.runSync(
      collectFilings(
        (start) =>
          Effect.sync(() => {
            starts.push(start);
            return page;
          }),
        '2026-01-01',
        2,
      ),
    );
    expect(filings.map(({ accession }) => accession)).toEqual(['a', 'b']);
    expect(starts).toEqual([0, 2]);
  });
});
