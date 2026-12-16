//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { pipelineState } from './pipeline.ts';

describe('pipelineState', () => {
  test('follows the pipeline from an empty script to running', ({ expect }) => {
    expect(pipelineState({ built: false, deployed: false })).toBe('draft');
    expect(pipelineState({ built: true, deployed: false })).toBe('untested');
    expect(pipelineState({ built: true, deployed: false, lastRun: 'success' })).toBe('tested');
    expect(pipelineState({ built: true, deployed: true, lastRun: 'success' })).toBe('live');
  });

  test('a failed run shows as failing whether or not the pipeline is deployed', ({ expect }) => {
    expect(pipelineState({ built: true, deployed: false, lastRun: 'failure' })).toBe('failing');
    expect(pipelineState({ built: true, deployed: true, lastRun: 'failure' })).toBe('failing');
  });

  test('an empty script is a draft even when its trigger is on', ({ expect }) => {
    expect(pipelineState({ built: false, deployed: true })).toBe('draft');
  });
});
