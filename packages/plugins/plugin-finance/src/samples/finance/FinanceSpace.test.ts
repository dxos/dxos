//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { buildArchive, histogram } from '@dxos/app-toolkit/testing';
import { Collection, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';

import { Finance } from '#types';

import * as FinanceSpace from './FinanceSpace.ts';

/** Archive entries are keyed by versioned DXN, so match on the typename part. */
const countOf = (counts: Record<string, number>, type: Type.AnyEntity) =>
  Object.entries(counts).find(([key]) => key.startsWith(`dxn:${Type.getTypename(type)}:`))?.[1] ?? 0;

describe('Finance template', () => {
  test(
    'seeds two portfolios, their accounts and the instruments they hold',
    { timeout: 120_000 },
    async ({ expect }) => {
      const { result, json } = await EffectEx.runPromise(buildArchive(FinanceSpace.make()));
      const { sample, statementRows } = result.finance;
      const counts = histogram(json);
      expect(countOf(counts, Finance.Portfolio)).toBe(2);
      expect(countOf(counts, Finance.Account)).toBe(sample.accounts.length + 1);
      expect(countOf(counts, Finance.Instrument)).toBe(8);
      expect(countOf(counts, Finance.Lot)).toBe(sample.lots.length);
      expect(countOf(counts, Finance.Transaction)).toBe(sample.transactions.length + statementRows);
      expect(countOf(counts, Finance.Valuation)).toBe(sample.valuations.length);
      expect(countOf(counts, Collection.Collection)).toBeGreaterThanOrEqual(1);
    },
  );
});
