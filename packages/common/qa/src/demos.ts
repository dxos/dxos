//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { RunSummary } from './matrix.ts';
import { TestResult } from './report.ts';

/** A recorded demo, whole, with the run it was sent in. */
export const Demo = Schema.Struct({ run: RunSummary, test: TestResult });
export interface Demo extends Schema.Schema.Type<typeof Demo> {}

/** Newest first. */
export const DemoList = Schema.Struct({ demos: Schema.Array(Demo) });
export interface DemoList extends Schema.Schema.Type<typeof DemoList> {}

/**
 * The newest `limit` items, and the others that started with the last of them: the next page is asked for by time, so a
 * page that ended inside a run would lose the rest of it.
 */
export const takePage = <Item>(items: readonly Item[], limit: number, startedAt: (item: Item) => string): Item[] => {
  const time = (item: Item) => Date.parse(startedAt(item));
  const sorted = [...items].sort((left, right) => time(right) - time(left));
  const last = sorted.at(limit - 1);
  return last === undefined ? sorted : sorted.filter((item) => time(item) >= time(last));
};
