//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export const InstrumentArticle: ComponentType<any> = lazy(() => import('./InstrumentArticle/index.ts'));
export const InstrumentCard: ComponentType<any> = lazy(() => import('./InstrumentCard/index.ts'));
export const PortfolioArticle: ComponentType<any> = lazy(() => import('./PortfolioArticle/index.ts'));
