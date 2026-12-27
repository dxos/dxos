//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

import { type DisplayNameDialogProps } from './DisplayNameDialog/DisplayNameDialog.tsx';

export type { DisplayNameDialogProps };

export const CallArticle: ComponentType<any> = lazy(() => import('./CallArticle/index.ts'));
export const CallDebugPanel: ComponentType<any> = lazy(() => import('./CallDebugPanel/index.ts'));
export const CallSidebar: ComponentType<any> = lazy(() => import('./CallSidebar/index.ts'));
export const DisplayNameDialog: ComponentType<DisplayNameDialogProps> = lazy(
  () => import('./DisplayNameDialog/index.ts'),
);
