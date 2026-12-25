//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import { type QaService } from '@dxos/qa';
import { makeMemoryClient, seedDemos, seedReports } from '@dxos/qa/testing';

import { DEMOS_PAGE, queriesOf } from './queries.ts';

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

  test('the demos are read page after page, up to the last', async ({ expect }) => {
    const [demo] = seedDemos(seedReports());
    const total = DEMOS_PAGE * 2;
    const client = makeMemoryClient(
      Array.from({ length: total }, (_, index) => {
        const id = `demo-${index}`;
        const startedAt = new Date(Date.UTC(2026, 11, 1) - index * 60_000).toISOString();
        return { ...demo, id, run: { ...demo.run, id, startedAt } };
      }),
    );
    const registry = AtomRegistry.make();
    const { demos } = queriesOf(client);
    const close = registry.mount(demos);
    const read = () => {
      const result = registry.get(demos);
      const pages = AsyncResult.isSuccess(result) ? result.value.items : [];
      return {
        ids: pages.flatMap((page) => page.demos.map(({ run }) => run.run.id)),
        hasOlder: pages.at(-1)?.hasOlder,
      };
    };
    await expect.poll(() => read().ids.length).toBe(DEMOS_PAGE);
    registry.set(demos, undefined);
    await expect.poll(() => read().ids.length).toBe(total);
    expect(new Set(read().ids).size).toBe(total);

    // The last page was full, so only the empty one after it says that there are no more.
    expect(read().hasOlder).toBe(true);
    registry.set(demos, undefined);
    await expect.poll(() => read().hasOlder).toBe(false);
    expect(read().ids).toHaveLength(total);
    close();
    registry.dispose();
  });

  test('another connection has its own answers', ({ expect }) => {
    expect(queriesOf(makeCounted().client).matrix).not.toBe(queriesOf(makeCounted().client).matrix);
  });
});
