//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { Obj } from '@dxos/echo';
import { type Projection } from '@dxos/echo-orm';
import { Organization } from '@dxos/types';

import { makePager } from './pager.ts';

const pageOf = (name: string, next?: string): Projection.QueryPage => ({
  objects: [Obj.make(Organization.Organization, { name })],
  next,
  sources: [],
  errors: {},
  unfit: 0,
  mapMs: 0,
  resident: 1,
});

/** A pager whose requests are answered by hand, so that answers can come late and out of order. */
const setup = () => {
  const requests: {
    request: Projection.PageRequest;
    signal: AbortSignal;
    resolve: (page: Projection.QueryPage) => void;
    reject: (cause: Error) => void;
  }[] = [];
  const pager = makePager(
    (request, signal) =>
      new Promise<Projection.QueryPage>((resolve, reject) => requests.push({ request, signal, resolve, reject })),
    Obj.instanceOf(Organization.Organization),
  );
  return { pager, requests, names: () => pager.getState().objects.map(({ name }) => name) };
};

/** Lets the handlers of settled promises run. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('pager', () => {
  test('is loading until its first page answers', async () => {
    const { pager, requests, names } = setup();
    expect(pager.getState()).toMatchObject({ objects: [], loading: true });
    pager.start();
    requests[0].resolve(pageOf('one'));
    await settle();
    expect(names()).toEqual(['one']);
    expect(pager.getState().loading).toBe(false);
  });

  test('asks for one page at a time, and appends it', async () => {
    const { pager, requests, names } = setup();
    pager.start();
    pager.loadMore();
    expect(requests).toHaveLength(1);
    requests[0].resolve(pageOf('one', 'cursor'));
    await settle();
    const { first } = pager.getState();
    pager.loadMore();
    pager.loadMore();
    expect(requests).toHaveLength(2);
    expect(requests[1].request.cursor).toBe('cursor');
    expect(pager.getState().loading).toBe(true);
    requests[1].resolve(pageOf('two'));
    await settle();
    expect(names()).toEqual(['one', 'two']);
    expect(pager.getState().first).toBe(first);
    pager.loadMore();
    expect(requests).toHaveLength(2);
  });

  test('cancels its request when it closes, and drops the answer and the failure that come late', async () => {
    const { pager, requests, names } = setup();
    pager.start();
    pager.close();
    expect(requests[0].signal.aborted).toBe(true);
    pager.start();
    requests[1].resolve(pageOf('new'));
    await settle();
    requests[0].resolve(pageOf('old'));
    await settle();
    expect(names()).toEqual(['new']);

    pager.close();
    pager.start();
    pager.close();
    requests[2].reject(new Error('Fiber was interrupted'));
    await settle();
    expect(pager.getState().error).toBeUndefined();
  });

  test('stops at a source that fails, and keeps the rows it has', async () => {
    const { pager, requests, names } = setup();
    pager.start();
    requests[0].resolve(pageOf('one', 'cursor'));
    await settle();
    pager.loadMore();
    requests[1].resolve({
      ...pageOf('one', 'cursor'),
      objects: [],
      sources: [{ mount: 'crm', state: 'limited', truncated: false, scan: false, sourceOrder: false, sqlMs: 0 }],
      errors: { crm: 'budget is spent' },
    });
    await settle();
    expect(names()).toEqual(['one']);
    expect(pager.getState()).toMatchObject({ next: undefined, loading: false });
    expect(pager.getState().error).toContain('crm (limited): budget is spent');
  });
});
