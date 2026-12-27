//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Annotation, Obj } from '@dxos/echo';
import { type ContentBlock, Message } from '@dxos/types';

import { findTurns, summarizeTurn } from './turn.ts';
import { type BlockOrigin, DeliveryAnnotation, type GetBlockInfo, type TurnInfo } from './types.ts';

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

const turn = (id: string, started: number, status: TurnInfo['status'] = 'done'): TurnInfo => ({
  id,
  started: at(started),
  status,
});

const rowsOf = (turns: ReturnType<typeof findTurns>, rows: readonly Message.Message[]) =>
  turns.map((turn) => turn.rows.map((row) => rows.indexOf(row)));

describe('findTurns', () => {
  test('with nothing recorded, each prompt starts a turn', ({ expect }) => {
    const rows = [
      row(1, 'assistant', text('hello')),
      row(2, 'user', text('question')),
      row(3, 'assistant', text('answer')),
      row(4, 'user', text('next')),
    ];
    expect(rowsOf(findTurns(rows), rows)).toEqual([[0], [1, 2], [3]]);
  });

  test('a recorded turn keeps every prompt it took up, and one with no prompt stands apart', ({ expect }) => {
    const rows = [
      row(1, 'user', text('question')),
      row(3, 'user', text('and this')),
      row(5, 'assistant', text('answer')),
      row(60, 'assistant', text('woken by an alarm')),
    ];
    const getTurn = (message: Message.Message) => (message === rows[3] ? turn('b', 59) : turn('a', 4));
    expect(rowsOf(findTurns(rows, { getTurn }), rows)).toEqual([[0, 1, 2], [3]]);
  });

  test('a row still streaming joins the running turn, never one that is over', ({ expect }) => {
    const rows = [row(1, 'user', text('question')), row(2, 'assistant', text('streaming'))];
    const getTurn = (status: TurnInfo['status']) => (message: Message.Message) =>
      message === rows[0] ? turn('a', 1, status) : undefined;
    expect(rowsOf(findTurns(rows, { getTurn: getTurn('running') }), rows)).toEqual([[0, 1]]);
    expect(rowsOf(findTurns(rows, { getTurn: getTurn('done') }), rows)).toEqual([[0], [1]]);
  });

  test('a prompt the agent has not taken up is in no turn', ({ expect }) => {
    const waiting = row(3, 'user', text('next'));
    Obj.update(waiting, (waiting) => Annotation.set(waiting, DeliveryAnnotation, 'delivered'));
    const rows = [row(1, 'user', text('question')), row(2, 'assistant', text('answer')), waiting];
    expect(rowsOf(findTurns(rows), rows)).toEqual([[0, 1]]);
  });

  test('turns running side by side keep to their own lanes', ({ expect }) => {
    const rows = [
      row(1, 'user', text('a')),
      row(2, 'user', text('b')),
      row(3, 'assistant', text('answer a')),
      row(4, 'assistant', text('answer b')),
    ];
    const laneOf = (message: Message.Message) => (rows.indexOf(message) % 2 === 0 ? 'a' : 'b');
    expect(rowsOf(findTurns(rows, { laneOf }), rows)).toEqual([
      [0, 2],
      [1, 3],
    ]);
  });
});

describe('summarizeTurn', () => {
  test('sums the requests, and counts from when the agent began rather than when the prompt was typed', ({
    expect,
  }) => {
    const question = row(1, 'user', text('question'));
    const call = row(23, 'assistant', stats('model-a', 100, 10));
    const answer = row(26, 'assistant', text('answer'), stats('model-a', 200, 20));
    const origins = new Map<Message.Message, BlockOrigin>([
      [question, 'local'],
      [call, 'edge'],
      [answer, 'edge'],
    ]);
    expect(summarizeTurn({ rows: [question, call, answer], info: turn('a', 20) }, infoFrom(origins))).toEqual({
      // The prompt was typed on a device, which says nothing about where it was answered.
      origins: ['edge'],
      models: ['model-a'],
      requests: 2,
      inputTokens: 300,
      outputTokens: 30,
      started: at(20),
      ended: at(26),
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
    expect(summarizeTurn({ rows }, infoFrom(origins)).origins).toEqual(['local', 'edge']);
    expect(summarizeTurn({ rows }).origins).toEqual([]);
  });

  test('a prompt with no answer yet has no end', ({ expect }) => {
    const summary = summarizeTurn({ rows: [row(1, 'user', text('question'))] });
    expect(summary).toMatchObject({ requests: 0, started: at(1) });
    expect(summary).not.toHaveProperty('ended');
  });
});
