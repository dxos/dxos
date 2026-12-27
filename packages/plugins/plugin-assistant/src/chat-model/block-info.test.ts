//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { FeedProtocol } from '@dxos/protocols';
import { type ContentBlock, Message } from '@dxos/types';

import { getBlockInfo, originOfBlock, recordBlock } from './block-info.ts';
import { projectThread } from './thread.ts';

const at = (second: number) => new Date(second * 1_000).toISOString();

const row = (second: number, role: 'user' | 'assistant', ...blocks: ContentBlock.Any[]) =>
  Message.make({ created: at(second), sender: { role }, blocks });

const text = (value: string): ContentBlock.Text => ({ _tag: 'text', text: value });

const call = (toolCallId: string): ContentBlock.ToolCall => ({
  _tag: 'toolCall',
  toolCallId,
  name: 'search',
  input: '{}',
  providerExecuted: false,
});

const result = (toolCallId: string): ContentBlock.ToolResult => ({
  _tag: 'toolResult',
  toolCallId,
  name: 'search',
  result: 'ok',
  providerExecuted: false,
});

describe('originOfBlock', () => {
  test('the EDGE worker is edge, any other actor local, and no block unknown', ({ expect }) => {
    expect(originOfBlock(FeedProtocol.formatBlockId(FeedProtocol.EDGE_ACTOR_ID, 3))).toBe('edge');
    expect(originOfBlock(FeedProtocol.formatBlockId('a-device', 3))).toBe('local');
    expect(originOfBlock(undefined)).toBeUndefined();
    expect(originOfBlock('malformed')).toBeUndefined();
  });
});

describe('getBlockInfo', () => {
  test('a folded run keeps the info of each message it was folded from', ({ expect }) => {
    const messages = [
      row(1, 'user', text('question')),
      row(3, 'assistant', call('a')),
      row(8, 'user', result('a')),
      row(9, 'assistant', text('answer')),
    ];
    recordBlock(messages[1], FeedProtocol.formatBlockId('a-device', 1));
    recordBlock(messages[2], FeedProtocol.formatBlockId(FeedProtocol.EDGE_ACTOR_ID, 1));

    const [prompt, run, answer] = projectThread({ feedMessages: messages }).messages;
    expect(getBlockInfo(prompt)).toEqual([{ created: at(1) }]);
    expect(getBlockInfo(run)).toEqual([
      { created: at(3), duration: 2_000, origin: 'local' },
      { created: at(8), duration: 5_000, origin: 'edge' },
    ]);
    expect(getBlockInfo(answer)).toEqual([{ created: at(9), duration: 1_000 }]);
  });

  test('results that landed together are not timed', ({ expect }) => {
    const [, run] = projectThread({
      feedMessages: [
        row(1, 'user', text('question')),
        row(2, 'assistant', call('a')),
        row(3, 'assistant', call('b')),
        row(9, 'user', result('a'), result('b')),
      ],
    }).messages;
    expect(getBlockInfo(run).map(({ duration }) => duration)).toEqual([1_000, 1_000, undefined, undefined]);
  });

  test('work after a prompt typed earlier counts from the message before it', ({ expect }) => {
    const { messages } = projectThread({
      feedMessages: [
        row(5, 'assistant', text('first')),
        row(2, 'user', text('typed while it worked')),
        row(7, 'assistant', text('second')),
      ],
    });
    expect(getBlockInfo(messages[2])[0].duration).toBe(2_000);
  });

  test('lanes running side by side are timed apart', ({ expect }) => {
    const feedMessages = [
      row(1, 'user', text('a')),
      row(2, 'user', text('b')),
      row(5, 'assistant', text('answer a')),
      row(6, 'assistant', text('answer b')),
    ];
    const laneOf = new Map(feedMessages.map(({ id }, index) => [id, index % 2 === 0 ? 'a' : 'b']));
    const { messages } = projectThread({ feedMessages, laneOf });
    expect(messages.map((message) => getBlockInfo(message)[0].duration)).toEqual([undefined, undefined, 4_000, 4_000]);
  });

  test("a prompt's own row keeps the info of the copy the agent took up", ({ expect }) => {
    const turn = row(4, 'user', text('question'));
    recordBlock(turn, FeedProtocol.formatBlockId('a-device', 1));
    const [prompt] = projectThread({
      feedMessages: [turn],
      outbox: [{ id: turn.id, created: at(3), blocks: [text('question')], known: new Set(), state: 'submitted' }],
    }).messages;
    expect(prompt).not.toBe(turn);
    expect(getBlockInfo(prompt)).toEqual([{ created: at(4), origin: 'local' }]);
  });
});
