//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { initialState, reduce, replay } from './reducer.ts';
import { type DiscoveryEvent, type ServiceListing } from './types.ts';

const listing: ServiceListing = {
  key: 'apify.com/acme/scraper',
  registry: 'apify.com',
  title: 'Scraper',
  methods: ['run', 'abort'],
  auth: 'token',
};

describe('reduce', () => {
  test('session-started clears the previous session', ({ expect }) => {
    const before = replay([{ type: 'service-discovered', at: 1, service: listing }]);
    const after = reduce(before, { type: 'session-started', at: 0, budgetUsd: 5 });
    expect(after).toEqual({ ...initialState, budgetUsd: 5 });
  });

  test('a call is pending until it finishes, and a failed one is counted but charges nothing', ({ expect }) => {
    const events: DiscoveryEvent[] = [
      { type: 'session-started', at: 0, budgetUsd: 1 },
      { type: 'service-discovered', at: 1, service: listing },
      { type: 'call-started', at: 2, id: 'c1', scriptId: 's1', key: listing.key, method: 'run' },
      { type: 'call-started', at: 3, id: 'c2', scriptId: 's2', key: listing.key, method: 'run' },
    ];
    expect(replay(events).calls.map((call) => call.status)).toEqual(['pending', 'pending']);

    const state = replay([
      ...events,
      { type: 'call-finished', at: 4, id: 'c1', costUsd: 0.5, error: 'no token' },
      { type: 'call-finished', at: 5, id: 'c2', costUsd: 0.25 },
    ]);
    expect(state.spentUsd).toBe(0.25);
    expect(state.calls).toMatchObject([
      { id: 'c1', scriptId: 's1', status: 'failed', costUsd: 0, error: 'no token' },
      { id: 'c2', scriptId: 's2', status: 'ok', costUsd: 0.25 },
    ]);
    expect(state.services[0]).toMatchObject({ calls: { run: 2 }, failures: { run: 1 }, costUsd: 0.25 });
  });

  test('a call finishes once', ({ expect }) => {
    const state = replay([
      { type: 'service-discovered', at: 1, service: listing },
      { type: 'call-started', at: 2, id: 'c1', scriptId: 's1', key: listing.key, method: 'run' },
      { type: 'call-finished', at: 3, id: 'c1', costUsd: 0.5 },
      { type: 'call-finished', at: 4, id: 'c1', costUsd: 0.5 },
    ]);
    expect(state.spentUsd).toBe(0.5);
  });

  test('a service discovered twice is listed once', ({ expect }) => {
    const state = replay([
      { type: 'service-discovered', at: 1, service: listing },
      { type: 'service-discovered', at: 2, service: listing },
    ]);
    expect(state.services).toHaveLength(1);
  });

  test('scripts collect output and their end', ({ expect }) => {
    const state = replay([
      { type: 'script-started', at: 10, id: 's1', title: 'One', source: 'return 1;' },
      { type: 'script-output', at: 20, id: 's1', line: '1' },
      { type: 'script-finished', at: 30, id: 's1', status: 'failed', error: 'boom' },
    ]);
    expect(state.scripts[0]).toMatchObject({
      index: 1,
      status: 'failed',
      output: ['1'],
      finishedAt: 30,
      error: 'boom',
    });
  });

  test('a registry sized again replaces its count', ({ expect }) => {
    const state = replay([
      { type: 'registry-sized', at: 0, registry: { id: 'apis.guru', name: 'APIs.guru', site: 'apis.guru' } },
      { type: 'registry-sized', at: 1, registry: { id: 'apis.guru', name: 'APIs.guru', site: 'apis.guru', count: 2 } },
    ]);
    expect(state.registries).toEqual([{ id: 'apis.guru', name: 'APIs.guru', site: 'apis.guru', count: 2 }]);
  });
});
