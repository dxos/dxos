//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export const AutocueArticle: ComponentType<any> = lazy(() => import('./AutocueArticle/index.ts'));
export const AutocueCompanion: ComponentType<any> = lazy(() => import('./AutocueCompanion/index.ts'));
