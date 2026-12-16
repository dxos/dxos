//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';

import * as Finance from './partial.ts';

const partials = { finance: Finance.Partial };

export type Result = { readonly finance: Finance.Provides };

/** A household's portfolios and instruments, so every finance surface has data to show. */
export const make = (): SampleSpace.Definition<typeof partials, Result> =>
  SampleSpace.make({
    space: { name: 'Finance', icon: 'chart-line', hue: 'green' },
    partials,
    build: (partials) => Effect.map(partials.finance(), (finance) => ({ finance })),
  });

export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({
    id: 'org.dxos.plugin.finance.template.finance',
    description:
      'Three years of a household portfolio (brokerage, retirement and checking) on the portfolio dashboard, ' +
      'a trading account known only from its statement, and the instruments both hold.',
    definition: make(),
  });
