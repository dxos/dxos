//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Finance from '@dxos/plugin-finance/Finance';

import { PortfolioProperties, PortfolioReports } from '#containers';
import { Ibkr } from '#types';

import { REPORTS_COMPANION } from '../constants.ts';

// The portfolio Article itself is plugin-finance's; these surfaces add what only an IBKR portfolio has.
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'portfolioProperties',
        // Carries the daily-sync trigger control, so only portfolios this connector syncs.
        filter: AppSurface.object(AppSurface.ObjectProperties, Finance.Portfolio, (data) =>
          Ibkr.isPortfolio(data.subject),
        ),
        component: PortfolioProperties,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'portfolioReports',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, REPORTS_COMPANION),
          AppSurface.companion(AppSurface.Article, Ibkr.isPortfolio),
        ),
        component: PortfolioReports,
        props: ({ role, data: { companionTo } }) => ({ role, portfolio: companionTo }),
      }),
    ]),
  ),
);
