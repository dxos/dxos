//
// Copyright 2026 DXOS.org
//

import { deflateRawSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';

import { Obj } from '@dxos/echo';

import { Finance } from '#types';

import { observationFacts } from '../pipeline/observation-facts.ts';
import { MARKET, companyIri } from '../pipeline/vocabulary.ts';
import { parseShortVolume } from './finra.ts';
import { parseHouseIndex, unzip } from './house.ts';

/** A zip archive of stored entries, written by hand so the reader is tested against the format, not itself. */
const zip = (files: Record<string, string>, deflate = false): Uint8Array => {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const raw = encoder.encode(content);
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(8, deflate ? 8 : 0, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, raw.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(10, deflate ? 8 : 0, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, raw.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, centrals.length, true);
  endView.setUint16(10, centrals.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, end];
  const archive = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    archive.set(part, at);
    at += part.length;
  }
  return archive;
};

const HOUSE = `﻿<?xml version="1.0" encoding="utf-8"?>
<FinancialDisclosure>
  <Member><First>Jane</First><Last>Doe</Last><FilingType>P</FilingType><StateDst>CA12</StateDst><Year>2026</Year><FilingDate>11/3/2026</FilingDate><DocID>20031234</DocID></Member>
  <Member><First>John</First><Last>Roe</Last><FilingType>A</FilingType><StateDst>TX01</StateDst><Year>2026</Year><FilingDate>11/4/2026</FilingDate><DocID>10070000</DocID></Member>
  <Member><First>Old</First><Last>Filer</Last><FilingType>P</FilingType><StateDst>NY03</StateDst><Year>2026</Year><FilingDate>1/9/2026</FilingDate><DocID>20020000</DocID></Member>
</FinancialDisclosure>`;

const predicates = (facts: ReturnType<typeof observationFacts>) => facts.map((fact) => fact.assertion.predicateIri);

describe('observation facts', () => {
  test('an insider sale is an insider-sells edge to the company, attributed to its filing', () => {
    const trade = Finance.makeObservation({
      key: { source: 'sec.gov', id: '0001197647-26-000013#1' },
      kind: 'insider-trade',
      symbol: 'NVDA',
      date: '2026-11-04',
      link: 'https://www.sec.gov/x',
      values: { shares: 500000, price: 182.5, sharesAfter: 23171360 },
      labels: { owner: 'COXE TENCH', role: 'director', code: 'S', direction: 'D' },
    });
    const facts = observationFacts(trade);
    expect(predicates(facts)).toContain(MARKET.insiderSells.iri);
    const sells = facts.find((fact) => fact.assertion.predicateIri === MARKET.insiderSells.iri);
    expect(sells?.assertion.object).toMatchObject({ entity: companyIri('NVDA') });
    expect(facts.every((fact) => fact.attribution.source === 'sec.gov:0001197647-26-000013#1')).toBe(true);
  });

  test('a daily bar writes its close, return and day, deterministically', () => {
    const bar = Finance.makeObservation({
      key: { source: 'query1.finance.yahoo.com', id: 'AAPL@2026-11-14' },
      kind: 'price',
      symbol: 'AAPL',
      date: '2026-11-14',
      values: { close: 182.16, open: 182, high: 186, low: 180, volume: 2e6, changePercent: -1 },
    });
    const facts = observationFacts(bar);
    expect(predicates(facts)).toEqual(
      expect.arrayContaining([MARKET.about.iri, MARKET.close.iri, MARKET.changePercent.iri, MARKET.observedOn.iri]),
    );
    expect(observationFacts(bar).map(({ id }) => id)).toEqual(facts.map(({ id }) => id));
  });
});

describe('FINRA', () => {
  test('short volume, kept for known listings', () => {
    const rows = parseShortVolume(
      'Date|Symbol|ShortVolume|ShortExemptVolume|TotalVolume|Market\n20261113|AAPL|400|10|1000|B,Q,N\n20261113|ZZZZ|1|0|2|Q\n',
    );
    expect(rows.map(({ symbol, date, values }) => [symbol, date, values.shortRatio])).toEqual([
      ['AAPL', '2026-11-13', 0.4],
    ]);
  });
});

describe('House disclosures', () => {
  test('unzips stored and deflated entries', () => {
    for (const deflate of [false, true]) {
      const files = unzip(zip({ 'a.txt': 'hello', '2026FD.xml': HOUSE }, deflate));
      expect(new TextDecoder().decode(files.get('a.txt'))).toBe('hello');
      // TextDecoder drops the byte-order mark.
      expect(new TextDecoder().decode(files.get('2026FD.xml'))).toBe(HOUSE.slice(1));
    }
  });

  test('periodic transaction reports since a day', () => {
    const [filing, ...rest] = parseHouseIndex(HOUSE, 2026, '2026-10-16');
    expect(rest).toEqual([]);
    expect(Obj.getMeta(filing).keys).toEqual([{ source: 'disclosures-clerk.house.gov', id: '20031234' }]);
    expect(filing).toMatchObject({
      kind: 'congress-filing',
      date: '2026-11-03',
      link: 'https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20031234.pdf',
      labels: { member: 'Jane Doe', district: 'CA12' },
    });
    expect(predicates(observationFacts(filing))).toContain(MARKET.disclosesTrades.iri);
  });
});
