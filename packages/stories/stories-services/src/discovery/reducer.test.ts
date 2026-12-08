//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { initialState, reduce, replay } from './reducer.ts';
import { BUDGET_USD, scenario } from './scenario.ts';
import { ReplaySource } from './source.ts';
import { type DemoEvent } from './types.ts';

const listing = {
  key: 'apify.com/acme/scraper',
  registry: 'apify.com',
  title: 'Scraper',
  methods: ['run', 'abort'],
  auth: 'token',
} as const;

describe('reduce', () => {
  test('session-started clears the previous session', ({ expect }) => {
    const before = replay(scenario);
    const after = reduce(before, { type: 'session-started', at: 0, budgetUsd: 5 });
    expect(after).toEqual({ ...initialState, budgetUsd: 5 });
  });

  test('a failed call is counted but charges nothing', ({ expect }) => {
    const events: DemoEvent[] = [
      { type: 'session-started', at: 0, budgetUsd: 1 },
      { type: 'service-discovered', at: 1, service: { ...listing, methods: [...listing.methods] } },
      { type: 'service-call', at: 2, key: listing.key, method: 'run', scriptId: 's1', costUsd: 0.5, error: 'no token' },
      { type: 'service-call', at: 3, key: listing.key, method: 'run', scriptId: 's1', costUsd: 0.25 },
    ];
    const state = replay(events);
    expect(state.spentUsd).toBe(0.25);
    expect(state.services[0]).toMatchObject({ calls: { run: 2 }, failures: { run: 1 }, costUsd: 0.25 });
  });

  test('a service discovered twice is listed once', ({ expect }) => {
    const service = { ...listing, methods: [...listing.methods] };
    const state = replay([
      { type: 'service-discovered', at: 1, service },
      { type: 'service-discovered', at: 2, service },
    ]);
    expect(state.services).toHaveLength(1);
  });

  test('scripts collect output and their end in the transcript order', ({ expect }) => {
    const state = replay([
      { type: 'message', at: 0, id: 'm1', role: 'user', text: 'hi' },
      { type: 'script-started', at: 10, id: 's1', title: 'One', source: 'return 1;' },
      { type: 'script-output', at: 20, id: 's1', line: '1' },
      { type: 'script-finished', at: 30, id: 's1', status: 'failed', error: 'boom' },
    ]);
    expect(state.transcript.map((entry) => entry.kind)).toEqual(['message', 'script']);
    expect(state.scripts[0]).toMatchObject({
      index: 1,
      status: 'failed',
      output: ['1'],
      finishedAt: 30,
      error: 'boom',
    });
    expect(state.now).toBe(30);
  });
});

describe('scenario', () => {
  test('ends within budget, with the Apify run failed and free', ({ expect }) => {
    const state = replay(scenario);
    expect(state.budgetUsd).toBe(BUDGET_USD);
    expect(state.spentUsd).toBeCloseTo(0.06);
    expect(state.registries.map((registry) => registry.id)).toEqual([
      'apis.guru',
      'apify.com',
      'registry.modelcontextprotocol.io',
      'composer',
    ]);
    expect(state.scripts.map((script) => script.status)).toEqual(['done', 'done', 'done', 'failed', 'done', 'done']);
    const apify = state.services.find((service) => service.registry === 'apify.com');
    expect(apify).toMatchObject({ costUsd: 0, failures: { run: 1 } });
    expect(state.artifacts.map((artifact) => artifact.kind).sort()).toEqual(['clip', 'itinerary', 'table', 'table']);
  });

  test('events are in time order', ({ expect }) => {
    scenario.slice(1).forEach((event, index) => expect(event.at).toBeGreaterThanOrEqual(scenario[index].at));
  });
});

describe('ReplaySource', () => {
  test('a subscriber receives the session so far, then each step', () => {
    const source = new ReplaySource(scenario, { cursor: 3 });
    const received: DemoEvent[] = [];
    const unsubscribe = source.subscribe((event) => received.push(event));
    expect(received).toHaveLength(3);
    source.step();
    expect(received).toHaveLength(4);
    expect(source.status).toMatchObject({ cursor: 4, playing: false });
    unsubscribe();
    source.dispose();
  });

  test('restart replays from session-started', () => {
    const source = new ReplaySource(scenario, { cursor: scenario.length, maxGap: 0 });
    let state = initialState;
    source.subscribe((event) => {
      state = reduce(state, event);
    });
    source.restart();
    expect(source.status.cursor).toBe(1);
    expect(state.transcript).toHaveLength(0);
    source.dispose();
  });

  test('play runs to the end', async () => {
    const source = new ReplaySource(scenario, { maxGap: 0 });
    const done = new Promise<void>((resolve) =>
      source.onStatus((status) => status.cursor === status.total && !status.playing && resolve()),
    );
    source.play();
    await done;
    expect(source.status.cursor).toBe(scenario.length);
  });
});
