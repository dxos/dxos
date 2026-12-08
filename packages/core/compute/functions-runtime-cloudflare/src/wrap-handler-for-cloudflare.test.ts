//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type TraceProtocol } from '@dxos/protocols';

import { forwardTrace } from './wrap-handler-for-cloudflare.ts';

describe('forwardTrace', () => {
  test('drain waits for every write still in flight', async ({ expect }) => {
    const received: string[] = [];
    const target: TraceProtocol.TraceService = {
      write: (events) =>
        new Promise<void>((resolve) =>
          setTimeout(() => {
            received.push(...events.map((event) => event.key));
            resolve();
          }, 10),
        ),
    };
    const trace = forwardTrace(target);

    trace.service.write([{ key: 'stage-1', isEphemeral: false, data: {} }]);
    trace.service.write([{ key: 'stage-2', isEphemeral: false, data: {} }]);
    await trace.drain();

    expect(received).toEqual(['stage-1', 'stage-2']);
  });

  test('a failed write neither throws nor holds the drain', async ({ expect }) => {
    const trace = forwardTrace({ write: () => Promise.reject(new Error('stub disposed')) as unknown as void });

    trace.service.write([{ key: 'stage', isEphemeral: false, data: {} }]);
    await expect(trace.drain()).resolves.toBeUndefined();
  });
});
