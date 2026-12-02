//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export const PortfolioProperties: ComponentType<any> = lazy(() => import('./PortfolioProperties/index.ts'));
export const PortfolioReports: ComponentType<any> = lazy(() => import('./PortfolioReports/index.ts'));
