//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Lanes from './Lanes.ts';
import { offeredTools } from './offered-tools.ts';
import * as Steps from './Steps.ts';
import * as Supervisor from './Supervisor.ts';

const names = (options: Parameters<typeof offeredTools>[0]) => offeredTools(options).map((tool) => tool.name);

describe('offeredTools', () => {
  test('offers the tools of the parts that are on, and the steps with a supervisor', ({ expect }) => {
    expect(names({})).toEqual([]);
    expect(names({ steps: true })).toEqual([...Steps.TOOLS]);
    expect(names({ supervisor: true })).toEqual([...Steps.TOOLS, Supervisor.START_WORK]);
    expect(names({ threads: true })).toEqual([...Lanes.TOOLS]);
  });
});
