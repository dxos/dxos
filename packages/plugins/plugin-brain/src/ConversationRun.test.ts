//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type AiUsage } from '@dxos/ai';
import { Pipeline } from '@dxos/echo-memory';

import * as ConversationRun from './ConversationRun.ts';

/** A model call whose provider did not report its cache. */
const CALL: AiUsage.Call = { model: 'model', inputTokens: 10, outputTokens: 5, start: 0, end: 1 };

const RUN: ConversationRun.Run = {
  id: 'dxn:conversation',
  name: 'general',
  unit: 'messages',
  status: 'done',
  start: 0,
  end: 1,
  read: 1,
  facts: 1,
  calls: [CALL, { ...CALL, cacheReadTokens: 3 }],
};

describe('ConversationRun', () => {
  test('a stored state holds a number for each cache count, which its schema has always required', ({ expect }) => {
    const [quad] = Pipeline.toQuads(ConversationRun.merge(undefined, RUN));
    const [state] = Pipeline.fromValues([quad.object.value]);
    expect(state.stages.flatMap(({ models }) => models)).toEqual([
      { model: 'model', calls: 2, inputTokens: 20, outputTokens: 10, cacheReadTokens: 3, cacheWriteTokens: 0 },
    ]);
  });
});
