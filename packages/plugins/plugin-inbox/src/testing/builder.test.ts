//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Builder } from './builder.ts';

describe('Builder', () => {
  test('every thread of the pool gets a message', ({ expect }) => {
    const { messages } = new Builder().createMessages(20, { threads: 12 }).build();
    expect(new Set(messages.map(({ threadId }) => threadId)).size).toBe(12);
  });
});
