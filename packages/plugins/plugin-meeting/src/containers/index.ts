//
// Copyright 2025 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export const MeetingArticle: ComponentType<any> = lazy(() => import('./MeetingArticle/index.ts'));
export const MeetingList: ComponentType<any> = lazy(() => import('./MeetingList/index.ts'));
