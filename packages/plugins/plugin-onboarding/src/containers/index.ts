//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export { type WelcomeContainerProps } from './WelcomeContainer/index.ts';

/** Onboarding-only UI: loaded when its dialog renders rather than in every tab. */
export const WelcomeContainer: ComponentType<any> = lazy(() => import('./WelcomeContainer/index.ts'));
