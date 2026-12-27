//
// Copyright 2026 DXOS.org
//
// @vitest-environment node

// Ingests SEC EDGAR filings, Form 4 insider trades and 13F holdings into the research pipeline's ECHO feeds under
// FINANCE_DIR (default ~/.local/share/dxos/finance/echo), where `moon run plugin-finance:run` extracts them. It writes
// to a persistent location, so it runs only from `moon run plugin-edgar:ingest` (which sets FINANCE_INGEST).

import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as Research from '@dxos/plugin-finance/Research';

import { EdgarResearchSource } from '../sources/research-source.ts';

const dir = process.env.FINANCE_DIR ?? join(homedir(), '.local/share/dxos/finance');

describe('SEC EDGAR ingest', () => {
  test.skipIf(!process.env.FINANCE_INGEST)(
    'ingests SEC EDGAR into the finance feeds',
    async ({ expect }) => {
      const results = await EffectEx.runPromise(
        Research.ingestInto(join(dir, 'echo'), {
          sources: [EdgarResearchSource],
          onResult: (result) => log.info(Research.formatResult(result)),
        }),
      );
      expect(results.length).toBeGreaterThan(0);
    },
    60 * 60_000,
  );
});
