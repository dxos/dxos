//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { activateHeadlessPlugins } from '@dxos/app-toolkit/testing';

import * as ComputeSamplesPlugin from '#meta';

import * as AgentDemo from './AgentDemo.ts';
import * as Mandelbrot from './Mandelbrot.ts';

describe('ComputeSamplesPlugin in workerd', () => {
  test('activates alone and contributes exactly the sample processes', async ({ expect }) => {
    const { failures, operationKeys, processKeys } = await activateHeadlessPlugins([ComputeSamplesPlugin.make()]);
    expect(failures).toEqual([]);
    expect(operationKeys).toEqual([]);
    expect([...processKeys].sort()).toEqual([AgentDemo.PROCESS_KEY, Mandelbrot.PROCESS_KEY].sort());
  });
});
