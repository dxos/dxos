//
// Copyright 2026 DXOS.org
//

/** The dashboards: testing as a whole, every test by where its code is and by the flow it checks, and the demos. */
export const DESIGNS = ['overview', 'tests', 'flows', 'demos'] as const;

export type Design = (typeof DESIGNS)[number];
