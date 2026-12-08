//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

import { type AddAccountDialogProps } from './AddAccountDialog/AddAccountDialog.tsx';

export type { AddAccountDialogProps };

export const AddAccountDialog: ComponentType<AddAccountDialogProps> = lazy(() => import('./AddAccountDialog/index.ts'));
