//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type ContentBlock, Message } from '@dxos/types';

import { summarizeTurn } from './turn.ts';
import { type BlockOrigin, type GetBlockInfo } from './types.ts';

const at = (second: number) => new Date(second * 1_000).toISOString();

const row = (second: number, role: 'user' | 'assistant', ...blocks: ContentBlock.Any[]) =>
  Message.make({ created: at(second), sender: { role }, blocks });

const text = (value: string): ContentBlock.Text => ({ _tag: 'text', text: value });

const stats = (model: string, inputTokens: number, outputTokens: number): ContentBlock.Stats => ({
  _tag: 'stats',
  model,
  usage: { inputTokens, outputTokens },
});

const infoFrom =
  (origins: ReadonlyMap<Message.Message, BlockOrigin>): GetBlockInfo =>
  (message) =>
    message.blocks.map(() => ({ created: message.created, origin: origins.get(message) }));

describe('summarizeTurn', () => {
  test('a turn runs to the next prompt and sums its requests', ({ expect }) => {
    const question = row(1, 'user', text('question'));
    const call = row(3, 'assistant', stats('model-a', 100, 10));
    const answer = row(6, 'assistant', text('answer'), stats('model-a', 200, 20));
    const next = row(60, 'user', text('next'));
    const origins = new Map<Message.Message, BlockOrigin>([
      [question, 'local'],
      [call, 'edge'],
      [answer, 'edge'],
    ]);
    expect(
      summarizeTurn([question, call, answer, next, row(90, 'assistant', stats('model-b', 1, 1))], 0, {
        getBlockInfo: infoFrom(origins),
      }),
    ).toEqual({
      // The prompt was typed on a device, which says nothing about where it was answered.
      origins: ['edge'],
      models: ['model-a'],
      requests: 2,
      inputTokens: 300,
      outputTokens: 30,
      started: at(1),
      duration: 5_000,
    });
  });

  test('a turn answered from both sides names both, and one from an unknown side names neither', ({ expect }) => {
    const edge = row(2, 'assistant', text('one'));
    const local = row(3, 'assistant', text('two'));
    const rows = [row(1, 'user', text('question')), edge, local];
    const origins = new Map<Message.Message, BlockOrigin>([
      [edge, 'edge'],
      [local, 'local'],
    ]);
    expect(summarizeTurn(rows, 0, { getBlockInfo: infoFrom(origins) })?.origins).toEqual(['local', 'edge']);
    expect(summarizeTurn(rows, 0)?.origins).toEqual([]);
  });

  test('a prompt with no answer yet has no duration', ({ expect }) => {
    const summary = summarizeTurn([row(1, 'user', text('question'))], 0);
    expect(summary).toMatchObject({ requests: 0, started: at(1) });
    expect(summary).not.toHaveProperty('duration');
  });

  test('turns running side by side keep to their own lanes', ({ expect }) => {
    const rows = [
      row(1, 'user', text('a')),
      row(2, 'user', text('b')),
      row(3, 'assistant', stats('model-a', 1, 1)),
      row(4, 'assistant', stats('model-b', 1, 1)),
    ];
    const laneOf = (message: Message.Message) => (rows.indexOf(message) % 2 === 0 ? 'a' : 'b');
    expect(summarizeTurn(rows, 0, { laneOf })?.models).toEqual(['model-a']);
    expect(summarizeTurn(rows, 1, { laneOf })?.models).toEqual(['model-b']);
  });
});
