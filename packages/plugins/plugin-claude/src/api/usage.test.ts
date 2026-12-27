//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, expect, it } from 'vitest';

import { UsageResponse, toLimits } from './usage.ts';

describe('toLimits', () => {
  it('lists the windows the plan has, as fractions, in order', () => {
    const usage = Schema.decodeUnknownSync(UsageResponse)({
      five_hour: { utilization: 42, resets_at: '2026-12-02T18:00:00Z' },
      seven_day: { utilization: 7.5, resets_at: '2026-12-08T09:00:00Z' },
      seven_day_opus: null,
      extra_usage: { is_enabled: false },
    });
    expect(toLimits(usage)).toEqual([
      { label: 'session', used: 0.42, resetsAt: new Date('2026-12-02T18:00:00Z') },
      { label: 'week', used: 0.075, resetsAt: new Date('2026-12-08T09:00:00Z') },
    ]);
  });

  it('clamps usage over the limit and keeps a window with no reset time', () => {
    expect(toLimits({ five_hour: { utilization: 130, resets_at: null } })).toEqual([
      { label: 'session', used: 1, resetsAt: undefined },
    ]);
  });
});
