//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import { type QaService } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { queriesOf } from './queries.ts';

/** The in-memory service, with each read of the matrix counted. */
const makeCounted = () => {
  const memory = makeMemoryClient(seedReports());
  const reads = { matrix: 0 };
  const client: QaService.Reader = {
    ...memory,
    getMatrix: (request) =>
      Effect.suspend(() => {
        reads.matrix++;
        return memory.getMatrix(request);
      }),
  };
  return { client, reads };
};

describe('queriesOf', () => {
  test('a view that comes back shows what was read, and does not read it again', async ({ expect }) => {
    const { client, reads } = makeCounted();
    const registry = AtomRegistry.make();
    const close = registry.mount(queriesOf(client).matrix);
    await expect.poll(() => AsyncResult.isSuccess(registry.get(queriesOf(client).matrix))).toBe(true);
    close();
    // The registry drops an atom without a view in a later task.
    await new Promise((resolve) => setTimeout(resolve, 20));

    const closeAgain = registry.mount(queriesOf(client).matrix);
    const result = registry.get(queriesOf(client).matrix);
    expect(AsyncResult.isSuccess(result) && !result.waiting).toBe(true);
    expect(reads.matrix).toBe(1);

    registry.refresh(queriesOf(client).matrix);
    await expect.poll(() => reads.matrix).toBe(2);
    closeAgain();
    registry.dispose();
  });

  test('another connection has its own answers', ({ expect }) => {
    expect(queriesOf(makeCounted().client).matrix).not.toBe(queriesOf(makeCounted().client).matrix);
  });
});
