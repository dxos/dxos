//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type ContentBlock } from '@dxos/types';

import { toEntries } from './ToolWidget.tsx';

const call = (toolCallId: string): ContentBlock.ToolCall => ({
  _tag: 'toolCall',
  toolCallId,
  name: 'eval',
  input: '{}',
  providerExecuted: false,
});

const result = (toolCallId: string, displayName: string): ContentBlock.ToolResult => ({
  _tag: 'toolResult',
  toolCallId,
  name: 'eval',
  result: '"ok"',
  displayName,
  providerExecuted: false,
});

describe('toEntries', () => {
  test('a result names the call with its id when one response made several calls', ({ expect }) => {
    const entries = toEntries([call('a'), call('b'), result('a', 'Scraper'), result('b', 'Forecast')]);
    expect(entries.map(({ id, title, active }) => ({ id, title, active }))).toEqual([
      { id: 'a', title: 'Scraper', active: false },
      { id: 'b', title: 'Forecast', active: false },
    ]);
  });
});
