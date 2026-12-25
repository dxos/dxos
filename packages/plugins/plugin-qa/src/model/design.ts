//
// Copyright 2026 DXOS.org
//

/** The dashboards: how testing goes as a whole, then every test by where its code is, and by the flow it checks. */
export const DESIGNS = ['overview', 'tests', 'flows'] as const;

export type Design = (typeof DESIGNS)[number];
