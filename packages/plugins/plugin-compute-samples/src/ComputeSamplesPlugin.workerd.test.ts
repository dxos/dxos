//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { activateHeadlessPlugins } from '@dxos/app-toolkit/testing';

import * as ComputeSamplesPlugin from '#meta';

import { AGENT_DEMO_PROCESS_KEY } from './processes/agent-demo.ts';
import { MANDELBROT_PROCESS_KEY } from './processes/mandelbrot.ts';

describe('ComputeSamplesPlugin in workerd', () => {
  test('activates alone and contributes exactly the sample processes', async ({ expect }) => {
    const { failures, operationKeys, processKeys } = await activateHeadlessPlugins([ComputeSamplesPlugin.make()]);
    expect(failures).toEqual([]);
    expect(operationKeys).toEqual([]);
    expect([...processKeys].sort()).toEqual([AGENT_DEMO_PROCESS_KEY, MANDELBROT_PROCESS_KEY].sort());
  });
});
