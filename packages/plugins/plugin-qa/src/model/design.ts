//
// Copyright 2026 DXOS.org
//

/** The dashboards: what needs attention, every test against an axis, and one test's metrics over time. */
export const DESIGNS = ['triage', 'grid', 'trends'] as const;

export type Design = (typeof DESIGNS)[number];
