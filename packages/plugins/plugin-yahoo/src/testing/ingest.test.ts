//
// Copyright 2026 DXOS.org
//
// @vitest-environment node

// Ingests daily bars of every known listing from Yahoo Finance into the research pipeline's `prices` feed under
// FINANCE_DIR (default ~/.local/share/dxos/finance/echo), where `moon run plugin-finance:run` extracts them. It writes
// to a persistent location, so it runs only from `moon run plugin-yahoo:ingest` (which sets FINANCE_INGEST).

import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as Research from '@dxos/plugin-finance/Research';

import { YahooResearchSource } from '../sources/research-source.ts';

const dir = process.env.FINANCE_DIR ?? join(homedir(), '.local/share/dxos/finance');

describe('Yahoo prices ingest', () => {
  test.skipIf(!process.env.FINANCE_INGEST)(
    'ingests daily bars into the finance prices feed',
    async ({ expect }) => {
      const results = await EffectEx.runPromise(
        Research.ingestInto(join(dir, 'echo'), {
          sources: [YahooResearchSource],
          onResult: (result) => log.info(Research.formatResult(result)),
        }),
      );
      expect(results.length).toBeGreaterThan(0);
    },
    60 * 60_000,
  );
});
