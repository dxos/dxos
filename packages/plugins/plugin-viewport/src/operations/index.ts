//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { ViewportOperation } from '#types';

export const ViewportOperationHandlerSet = OperationHandlerSet.lazy([
  ViewportOperation.QueryGraph.pipe(Operation.lazyHandler(() => import('./query-graph.ts'))),
  ViewportOperation.ListSurfaces.pipe(Operation.lazyHandler(() => import('./list-surfaces.ts'))),
  ViewportOperation.CaptureSurface.pipe(Operation.lazyHandler(() => import('./capture-surface.ts'))),
]);
