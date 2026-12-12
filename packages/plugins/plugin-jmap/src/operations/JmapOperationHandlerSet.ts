//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { JmapOperation } from '#types';

export const handlers = OperationHandlerSet.lazy([
  JmapOperation.GetJmapCalendars.pipe(Operation.lazyHandler(() => import('./calendar/list/handler.ts'))),
  JmapOperation.MaterializeJmapCalendarTarget.pipe(
    Operation.lazyHandler(() => import('./calendar/materialize/handler.ts')),
  ),
  JmapOperation.JmapCalendarSync.pipe(Operation.lazyHandler(() => import('./calendar/sync/handler.ts'))),
  JmapOperation.GetJmapAddressBooks.pipe(Operation.lazyHandler(() => import('./contacts/list/handler.ts'))),
  JmapOperation.JmapContactsSync.pipe(Operation.lazyHandler(() => import('./contacts/sync/handler.ts'))),
  JmapOperation.MaterializeJmapTarget.pipe(Operation.lazyHandler(() => import('./mail/materialize/handler.ts'))),
  JmapOperation.JmapSend.pipe(Operation.lazyHandler(() => import('./mail/send/index.ts'))),
  JmapOperation.JmapSync.pipe(Operation.lazyHandler(() => import('./mail/sync/index.ts'))),
]);
