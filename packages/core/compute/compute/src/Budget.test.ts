//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { describe, test } from 'vitest';

import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Task } from '@dxos/types';

import * as Budget from './Budget.ts';
import * as ServiceBroker from './ServiceBroker.ts';
import * as Trace from './Trace.ts';

class Scraper extends Context.Service<
  Scraper,
  { readonly run: (input: unknown) => Effect.Effect<readonly number[]> }
>()('test/Scraper') {}

class Resolver extends Context.Service<
  Resolver,
  { readonly model: (name: string, options?: { readonly thinking?: boolean }) => unknown }
>()('test/Resolver') {}

const record = (props: Partial<Budget.CostRecord> & Pick<Budget.CostRecord, 'costUsd'>): Budget.CostRecord => ({
  service: 'cloudflare-ai/video',
  method: 'generate',
  timestamp: 0,
  ...props,
});

describe('Budget', () => {
  test('is an aspect of any object, set and cleared without changing its type', ({ expect }) => {
    const task = Task.make({ title: 'Make a trailer' });
    expect(Option.isNone(Budget.get(task))).toBe(true);

    Budget.set(task, { limitUsd: 5, policy: 'block' });
    expect(Budget.get(task).pipe(Option.getOrUndefined)).toEqual({ limitUsd: 5, policy: 'block' });
    expect(Obj.instanceOf(Task.Task, task)).toBe(true);

    Budget.set(task, undefined);
    expect(Option.isNone(Budget.get(task))).toBe(true);
  });

  test('rejects a negative limit', ({ expect }) => {
    const task = Task.make({ title: 'Make a trailer' });
    expect(() => Budget.set(task, { limitUsd: -1 })).toThrow();
  });

  test('a task is charged for the runs working on it', ({ expect }) => {
    const task = Task.make({ title: 'Make a trailer' });
    const taskUri = Obj.getURI(task);
    const records = [
      record({ costUsd: 1.5, subject: 'session-a', tasks: [taskUri] }),
      record({ costUsd: 0.5, subject: 'session-b', tasks: [taskUri] }),
      record({ costUsd: 3, subject: 'session-a' }),
    ];
    expect(Budget.spent(records, task)).toBe(2);
    expect(Budget.spent(records, 'session-a')).toBe(4.5);
  });

  test('lines group a tool call’s records by service and method, costliest first', ({ expect }) => {
    const records = [
      record({ costUsd: 0.01, service: 'apis.guru/weather', method: 'forecast', toolCallId: 'tc-1' }),
      record({ costUsd: 0.4, toolCallId: 'tc-1' }),
      record({ costUsd: 0.4, toolCallId: 'tc-1' }),
      record({ costUsd: 9, toolCallId: 'tc-2' }),
    ];
    expect(Budget.lines(Budget.forToolCall(records, 'tc-1'))).toEqual([
      { service: 'cloudflare-ai/video', method: 'generate', calls: 2, costUsd: 0.8 },
      { service: 'apis.guru/weather', method: 'forecast', calls: 1, costUsd: 0.01 },
    ]);
  });

  test('status warns near the limit and reports it exceeded past it', ({ expect }) => {
    expect(Budget.status(undefined, 3).level).toBe('unbudgeted');
    expect(Budget.status({ limitUsd: 10 }, 3).level).toBe('ok');
    expect(Budget.status({ limitUsd: 10 }, 8).level).toBe('warning');
    expect(Budget.status({ limitUsd: 10 }, 12).level).toBe('exceeded');
    expect(Budget.status({ limitUsd: 0 }, 0).level).toBe('ok');
  });

  test('admit applies the policy only to a call that would cross the limit', ({ expect }) => {
    expect(Budget.admit(undefined, 100, 100)).toBe('allow');
    expect(Budget.admit({ limitUsd: 10 }, 8, 2)).toBe('allow');
    expect(Budget.admit({ limitUsd: 10 }, 8, 3)).toBe('ask');
    expect(Budget.admit({ limitUsd: 10, policy: 'block' }, 8, 3)).toBe('block');
  });

  test('cost records are read from service-call trace events', ({ expect }) => {
    const events: Trace.Event[] = [
      { timestamp: 1, type: Trace.ServiceCall.key, data: { service: 's', method: 'm', costUsd: 2, start: 1, end: 5 } },
      { timestamp: 2, type: Trace.ScriptPrint.key, data: {} },
    ];
    expect(Budget.fromTrace(events, { subject: 'session-a' })).toEqual([
      { service: 's', method: 'm', costUsd: 2, toolCallId: undefined, timestamp: 5, subject: 'session-a' },
    ]);
  });

  test('a call is priced by what it reports, else by the listing and the units it used', ({ expect }) => {
    // A clip states its own cost.
    expect(Budget.priceOf({ pricePerSecond: 0.1 }, { duration: 4 }, { duration: 4, cost: 0.5 })).toBe(0.5);
    expect(Budget.priceOf({ pricePerSecond: 0.1 }, { duration: 4 }, { url: 'x' })).toBeCloseTo(0.4);
    // An Apify actor: its start fee and a price per dataset item.
    const apify = { pricing: { free: false, startUsd: 0.01, perResultUsd: 0.002, primaryEventUsd: 0.005 } };
    expect(Budget.priceOf(apify, {}, [1, 2, 3])).toBeCloseTo(0.016);
    expect(Budget.priceOf({ pricing: { free: true } }, {}, [1, 2])).toBe(0);
    expect(Budget.priceOf({ pricing: { perCall: 0.25 } }, {}, {})).toBe(0.25);
    expect(Budget.priceOf({ title: 'free' }, {}, {})).toBe(0);
  });

  test('a recorded subject wins over the attribution of whoever reads the trace', ({ expect }) => {
    const events: Trace.Event[] = [
      {
        timestamp: 1,
        type: Trace.ServiceCall.key,
        data: { service: 's', method: 'm', costUsd: 1, subject: 'session-b', start: 1, end: 2 },
      },
    ];
    expect(Budget.fromTrace(events, { subject: 'session-a' })[0].subject).toBe('session-b');
  });

  test('a cost the provider reports while it answers wins over the listed price', async ({ expect }) => {
    const calls: unknown[] = [];
    const writer: Trace.Writer = { write: (_event, payload) => calls.push(payload) };
    const broker = ServiceBroker.succeed(Scraper, () =>
      Effect.succeed({ run: () => Budget.reportCost(0.42).pipe(Effect.as([1, 2, 3])) }),
    );
    const items = await ServiceBroker.resolve(Scraper, {}).pipe(
      Effect.flatMap((scraper) => scraper.run({})),
      Effect.provideService(ServiceBroker.ServiceBroker, Budget.meter(broker, { writer, toolCallId: 'tc-1' })),
      Effect.scoped,
      EffectEx.runPromise,
    );
    expect(items).toEqual([1, 2, 3]);
    expect(calls).toMatchObject([{ service: 'test/Scraper', method: 'run', costUsd: 0.42, toolCallId: 'tc-1' }]);
    // Unmetered, reporting is a no-op.
    await EffectEx.runPromise(Budget.reportCost(1));
  });

  test('a metered method gets every argument it is called with', async ({ expect }) => {
    const broker = ServiceBroker.succeed(Resolver, () => Effect.succeed({ model: (...args) => args }));
    const resolver = await ServiceBroker.resolve(Resolver, {}).pipe(
      Effect.provideService(ServiceBroker.ServiceBroker, Budget.meter(broker, { writer: { write: () => {} } })),
      Effect.scoped,
      EffectEx.runPromise,
    );
    expect(resolver.model('small', { thinking: false })).toEqual(['small', { thinking: false }]);
  });
});
