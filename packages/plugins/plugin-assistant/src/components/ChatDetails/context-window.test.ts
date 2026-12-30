//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type ContentBlock, Message } from '@dxos/types';

import { type ContextCategoryId, type ContextWindowBreakdown, computeContextWindow } from './context-window.ts';

const text = (text: string): ContentBlock.Any => ({ _tag: 'text', text });

const note = (text: string): ContentBlock.Any => ({ _tag: 'text', text, disposition: 'synthetic' });

const call = (input: string): ContentBlock.Any => ({
  _tag: 'toolCall',
  toolCallId: '1',
  name: 'eval',
  input,
  providerExecuted: false,
});

const result = (result: ContentBlock.ToolResult['result']): ContentBlock.Any => ({
  _tag: 'toolResult',
  toolCallId: '1',
  name: 'eval',
  result,
  providerExecuted: false,
});

const usage = (inputTokens: number): ContentBlock.Any => ({ _tag: 'stats', usage: { inputTokens, outputTokens: 0 } });

const words = (count: number) => 'word '.repeat(count);

const tokens = ({ segments }: ContextWindowBreakdown, id: ContextCategoryId) =>
  segments.find((segment) => segment.id === id)?.tokens ?? 0;

describe('computeContextWindow', () => {
  test('counts tool calls and results as messages, not as tools', ({ expect }) => {
    const breakdown = computeContextWindow({
      messages: [
        Message.make({ sender: { role: 'user' }, blocks: [text('Go.')] }),
        Message.make({ sender: { role: 'assistant' }, blocks: [call(words(100))] }),
        Message.make({ sender: { role: 'tool' }, blocks: [result(words(1_000))] }),
      ],
    });
    expect(tokens(breakdown, 'tools')).toBe(0);
    expect(breakdown.toolActivityTokens).toBeGreaterThan(1_000);
    expect(tokens(breakdown, 'messages')).toBeGreaterThan(breakdown.toolActivityTokens);
  });

  test('counts the calls and results of earlier turns whole, as messages', ({ expect }) => {
    const turn = [
      Message.make({ sender: { role: 'user' }, blocks: [text('Go.')] }),
      Message.make({ sender: { role: 'assistant' }, blocks: [call(words(100))] }),
      Message.make({ sender: { role: 'tool' }, blocks: [result(words(1_000))] }),
    ];
    const breakdown = computeContextWindow({
      messages: [
        ...turn,
        ...Array.from({ length: 5 }, () => Message.make({ sender: { role: 'user' }, blocks: [text('And?')] })),
      ],
    });
    expect(tokens(breakdown, 'tools')).toBe(0);
    expect(breakdown.toolActivityTokens).toBeGreaterThan(1_000);
  });

  test('counts tools from the definitions the request offers', ({ expect }) => {
    const small = { name: 'eval', description: 'Runs code.' };
    const large = { ...small, parameters: { type: 'object', description: words(500) } };
    expect(tokens(computeContextWindow({ tools: [small] }), 'tools')).toBeLessThan(50);
    expect(tokens(computeContextWindow({ tools: [large] }), 'tools')).toBeGreaterThan(500);
    expect(tokens(computeContextWindow({ skills: [{ text: 'Be brief.' }] }), 'tools')).toBe(0);
  });

  test('counts a harness note it does not recognise as context', ({ expect }) => {
    const breakdown = computeContextWindow({
      messages: [
        Message.make({ sender: { role: 'user' }, blocks: [note(`Mode: worker. ${words(200)}`)] }),
        Message.make({ sender: { role: 'user' }, blocks: [note('Anything else.')] }),
      ],
    });
    expect(tokens(breakdown, 'context')).toBeGreaterThan(200);
    expect(tokens(breakdown, 'tools')).toBe(0);
  });

  test('counts an image in a tool result as an image, not as its base64 text', ({ expect }) => {
    const breakdown = computeContextWindow({
      messages: [
        Message.make({
          sender: { role: 'tool' },
          blocks: [
            result({
              _tag: '~@dxos/types/ContentBlock.ContentBlockResult',
              content: [
                { _tag: 'text', text: 'A chart.' },
                {
                  _tag: 'image',
                  source: { type: 'base64', mediaType: 'image/png', data: 'iVBORw0KGgo'.repeat(10_000) },
                },
              ],
            }),
          ],
        }),
      ],
    });
    expect(breakdown.toolActivityTokens).toBeGreaterThan(500);
    expect(breakdown.toolActivityTokens).toBeLessThan(2_000);
  });

  test('counts an unnamed file by its type, not by the content in its URL', ({ expect }) => {
    const url = `data:application/pdf;base64,${'JVBERi0xLjQK'.repeat(10_000)}`;
    const breakdown = computeContextWindow({
      messages: [
        Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'file', url, mediaType: 'application/pdf' }] }),
      ],
    });
    expect(tokens(breakdown, 'context')).toBeLessThan(50);
  });

  test('counts only the skills whose instructions fit the budget, and the rest by name', ({ expect }) => {
    const skill = (name: string, length: number) => ({ name, description: 'Does things.', text: words(length / 5) });
    // The second does not fit beside the first; the third fits in what is left.
    const skills = [skill('one', 15_000), skill('two', 15_000), skill('three', 5_000)];
    const named = { name: 'two', text: 'Does things.' };
    const budgeted = tokens(computeContextWindow({ skills, instructionsBudget: 24_000 }), 'skills');
    expect(budgeted).toBe(tokens(computeContextWindow({ skills: [skills[0], named, skills[2]] }), 'skills'));
    expect(budgeted).toBeLessThan(tokens(computeContextWindow({ skills }), 'skills'));
  });

  test('shows what the provider counted beyond the estimates as other', ({ expect }) => {
    const messages = [
      Message.make({ sender: { role: 'user' }, blocks: [text(words(100))] }),
      Message.make({ sender: { role: 'assistant' }, blocks: [text('Done.'), usage(50_000)] }),
    ];
    const estimated = computeContextWindow({
      messages: [Message.make({ sender: { role: 'user' }, blocks: [text(words(100))] })],
    });
    const breakdown = computeContextWindow({ messages });
    expect(breakdown.usedTokens).toBe(50_000);
    expect(tokens(breakdown, 'instructions')).toBe(tokens(estimated, 'instructions'));
    expect(tokens(breakdown, 'messages')).toBeLessThan(150);
    expect(tokens(breakdown, 'other')).toBeGreaterThan(49_000);
  });

  test('scales estimates above the provider count down to it', ({ expect }) => {
    const breakdown = computeContextWindow({
      messages: [
        Message.make({ sender: { role: 'tool' }, blocks: [result(words(10_000))] }),
        Message.make({ sender: { role: 'assistant' }, blocks: [text('Done.'), usage(5_000)] }),
      ],
    });
    expect(breakdown.usedTokens).toBe(5_000);
    expect(tokens(breakdown, 'other')).toBe(0);
    expect(breakdown.toolActivityTokens).toBeLessThanOrEqual(tokens(breakdown, 'messages'));
  });

  test('adds what was written after the last request to its count', ({ expect }) => {
    const messages = [
      Message.make({ sender: { role: 'user' }, blocks: [text('Go.')] }),
      Message.make({ sender: { role: 'assistant' }, blocks: [text('Done.'), usage(5_000)] }),
    ];
    const breakdown = computeContextWindow({
      messages: [...messages, Message.make({ sender: { role: 'tool' }, blocks: [result(words(100))] })],
      laterMessages: [Message.make({ sender: { role: 'assistant' }, blocks: [text(words(200)), usage(90_000)] })],
    });
    expect(breakdown.usedTokens).toBeGreaterThan(5_300);
    expect(breakdown.usedTokens).toBeLessThan(5_400);
  });

  test("the cached count is the last request's own, not that of a thread that joined after it", ({ expect }) => {
    const reply = (cacheReadTokens?: number) =>
      Message.make({
        sender: { role: 'assistant' },
        blocks: [
          text('Done.'),
          {
            _tag: 'stats',
            usage: {
              inputTokens: 5_000,
              outputTokens: 0,
              ...(cacheReadTokens === undefined ? {} : { cacheReadTokens }),
            },
          },
        ],
      });
    const cached = (later: Message.Message) =>
      computeContextWindow({ messages: [reply(3_000)], laterMessages: [later] }).cachedTokens;
    expect(cached(reply(80_000))).toBe(3_000);
    expect(cached(reply())).toBe(3_000);
  });
});
