//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { DebugOperation } from '#types';

export const handlers = OperationHandlerSet.lazy([
  DebugOperation.InsertLoremIpsum.pipe(Operation.lazyHandler(() => import('./insert-lorem-ipsum.ts'))),
  DebugOperation.OpenPage.pipe(Operation.lazyHandler(() => import('./open-page.ts'))),
  DebugOperation.Snapshot.pipe(Operation.lazyHandler(() => import('./snapshot.ts'))),
  DebugOperation.CreateSpaceFromTemplate.pipe(Operation.lazyHandler(() => import('./create-space-from-template.ts'))),
  DebugOperation.CreateTestAccount.pipe(Operation.lazyHandler(() => import('./create-test-account.ts'))),
  DebugOperation.Uppercase.pipe(Operation.lazyHandler(() => import('./uppercase.ts'))),
  DebugOperation.Undo.pipe(Operation.lazyHandler(() => import('./undo.ts'))),
  DebugOperation.SendSampleMail.pipe(Operation.lazyHandler(() => import('./send-sample-mail.ts'))),
  DebugOperation.AddSampleMail.pipe(Operation.lazyHandler(() => import('./add-sample-mail.ts'))),
]);
