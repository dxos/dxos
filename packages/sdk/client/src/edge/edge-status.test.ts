//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Event, Stream } from '@dxos/async';
import { buf } from '@dxos/protocols/buf';
import {
  EdgeStatus_ConnectionState,
  EdgeStatusSchema,
  type QueryEdgeStatusResponse,
  QueryEdgeStatusResponseSchema,
} from '@dxos/protocols/buf/dxos/client/services_pb';

import { subscribeEdgeStatus } from './edge-status.ts';

describe('subscribeEdgeStatus', () => {
  test('follows the status of the services reconnected to', async ({ expect }) => {
    const reconnected = new Event<{ isOwner: boolean }>();
    const senders: Array<(message: QueryEdgeStatusResponse) => void> = [];
    let closed = 0;
    const queryEdgeStatus = () =>
      new Stream<QueryEdgeStatusResponse>(({ next }) => {
        senders.push(next);
        return () => {
          closed++;
        };
      });

    const states: Array<EdgeStatus_ConnectionState | undefined> = [];
    const unsubscribe = subscribeEdgeStatus(
      {
        reconnected,
        services: { EdgeAgentService: { queryEdgeStatus, createAgent: unused, queryAgentStatus: unused } },
      },
      (status) => states.push(status?.state),
    );
    await expect.poll(() => senders.length).toBe(1);
    senders[0](response(EdgeStatus_ConnectionState.NOT_CONNECTED));
    await expect.poll(() => states).toEqual([EdgeStatus_ConnectionState.NOT_CONNECTED]);

    reconnected.emit({ isOwner: true });
    await expect.poll(() => senders.length).toBe(2);
    expect(closed).toBe(1);
    senders[1](response(EdgeStatus_ConnectionState.CONNECTED));
    await expect.poll(() => states.at(-1)).toBe(EdgeStatus_ConnectionState.CONNECTED);

    unsubscribe();
    await expect.poll(() => closed).toBe(2);
    reconnected.emit({ isOwner: true });
    expect(senders).toHaveLength(2);
  });
});

const unused = (): never => {
  throw new Error('not used');
};

const response = (state: EdgeStatus_ConnectionState): QueryEdgeStatusResponse =>
  buf.create(QueryEdgeStatusResponseSchema, { status: buf.create(EdgeStatusSchema, { state }) });
