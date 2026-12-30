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

  test('the runs of main are asked for, and not picked from the newest of every branch', async ({ expect }) => {
    const reports = seedReports();
    const ids = new Set(reports.map(({ run }) => run.id));
    // As many newer runs of another branch as one read of every branch holds.
    const others = Array.from({ length: 30 }, (_, index) => {
      const id = `other-${index}`;
      const startedAt = new Date(Date.UTC(2099, 0, 1) + index * 60_000).toISOString();
      return {
        ...reports[0],
        id,
        run: { ...reports[0].run, id, startedAt },
        source: { ...reports[0].source, branch: 'feature' },
      };
    });
    const registry = AtomRegistry.make();
    const { matrix, mainMatrix } = queriesOf(makeMemoryClient([...reports, ...others]));
    const closes = [matrix, mainMatrix].map((atom) => registry.mount(atom));
    const runsOf = (atom: typeof matrix) => {
      const result = registry.get(atom);
      return AsyncResult.isSuccess(result) ? result.value.runs.map(({ run }) => run.id) : [];
    };
    await expect.poll(() => runsOf(matrix).length).toBeGreaterThan(0);
    await expect.poll(() => runsOf(mainMatrix).length).toBeGreaterThan(0);
    expect(runsOf(matrix).some((id) => ids.has(id))).toBe(false);
    expect(runsOf(mainMatrix).every((id) => ids.has(id))).toBe(true);
    closes.forEach((close) => close());
    registry.dispose();
  });

  test('the counts are those of main, read once with each answer of the matrix', async ({ expect }) => {
    const { client: counted } = makeCounted();
    const asked: QaService.CurrentCountsQuery[] = [];
    const client: QaService.Reader = {
      ...counted,
      getCurrentCounts: (query) =>
        Effect.suspend(() => {
          asked.push(query);
          return counted.getCurrentCounts(query);
        }),
    };
    const registry = AtomRegistry.make();
    const { current, mainMatrix } = queriesOf(client);
    const closes = [registry.mount(mainMatrix), registry.mount(current)];
    await expect.poll(() => AsyncResult.isSuccess(registry.get(current))).toBe(true);
    expect(asked).toEqual([{ branch: 'main' }]);
    closes.forEach((close) => close());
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
