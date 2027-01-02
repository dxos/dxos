//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren } from 'react';
import { afterEach, describe, expect, test } from 'vitest';

import { Model } from '@dxos/ai';
import { AiContext } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import * as AtomEx from '@dxos/effect/AtomEx';
import { Text } from '@dxos/schema';
import { type ContentBlock, Message } from '@dxos/types';

import { ChatContextPanel } from './ChatDetails.tsx';
import { computeContextWindow } from './context-window.ts';

describe('context drawer', () => {
  afterEach(cleanup);

  const TestLayer = TestDatabaseLayer({
    types: [Agent.Session, Feed.Feed, Instructions.Instructions, Skill.Skill, Text.Text],
  });

  const setup = Effect.fnUntraced(function* () {
    const db = yield* Database.Service;
    const feed = yield* Database.add(Feed.make());
    const runtime = yield* Effect.context<Database.Service>();
    const registry = AtomEx.makeRegistry();
    const context = new AiContext.Binder({ feed, runtime, registry });
    yield* Effect.promise(() => context.open());
    const wrapper = ({ children }: PropsWithChildren) => (
      <RegistryContext.Provider value={registry}>{children}</RegistryContext.Provider>
    );
    return { db: db.db, feed, context, wrapper };
  });

  test('shows the context of a chat that is not stored yet', async () => {
    await Effect.gen(function* () {
      const { db, feed, context, wrapper } = yield* setup();
      const chat = Agent.makeSession({ feed: Ref.make(feed) });
      render(<ChatContextPanel chat={chat} db={db} context={context} />, { wrapper });
      expect(screen.queryByTestId('assistant.details.context')).not.toBeNull();
      expect(screen.queryByTestId('assistant.details.context-window')).not.toBeNull();
      yield* Effect.promise(() => context.close());
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('renders the context window graphic with segments across instructions, skills, context, messages, and tools', async () => {
    await Effect.gen(function* () {
      const { db, feed, context, wrapper } = yield* setup();
      const instructions = yield* Database.add(Instructions.make({ text: 'Always read AGENTS.md first.' }));
      const skill = yield* Database.add(
        Obj.make(Skill.Skill, {
          name: 'Dev Shell',
          instructions: Template.make({ source: 'Run commands and apply edits.' }),
          tools: [],
        }),
      );
      const doc = yield* Database.add(Text.make({ content: 'Reference notes' }));
      yield* Effect.promise(() => context.bind({ skills: [Ref.make(skill)], objects: [Ref.make(doc)] }));

      const chat = yield* Database.add(
        Agent.makeSession({
          feed: Ref.make(feed),
          instructions: Ref.make(instructions),
          session: { model: Model.claudeSonnet5.id },
        }),
      );

      const messages = [
        Message.make({
          sender: { role: 'user' },
          blocks: [{ _tag: 'text', text: 'Inspect the repository.' }],
        }),
        Message.make({
          sender: { role: 'assistant' },
          blocks: [
            { _tag: 'toolCall', toolCallId: '1', name: 'bash', input: '{"script":"ls"}', providerExecuted: false },
            { _tag: 'toolResult', toolCallId: '1', name: 'bash', result: 'README.md', providerExecuted: false },
            { _tag: 'text', text: 'Found README.md.' },
            {
              _tag: 'stats',
              usage: { inputTokens: 12_000, outputTokens: 200, totalTokens: 12_200, cacheReadTokens: 8_000 },
            },
          ],
        }),
      ];

      const request = { tools: [{ name: 'bash', description: 'Runs a script.' }] };
      render(<ChatContextPanel chat={chat} db={db} context={context} messages={messages} request={request} />, {
        wrapper,
      });

      expect(screen.queryByTestId('assistant.details.context-window')).not.toBeNull();
      expect(screen.queryByTestId('assistant.details.context-window.bar')).not.toBeNull();
      yield* Effect.promise(() =>
        waitFor(() => {
          for (const category of ['instructions', 'skills', 'context', 'messages', 'tools']) {
            expect(screen.queryByTestId(`assistant.details.context-window.segment.${category}`)).not.toBeNull();
          }
          expect(screen.queryByTestId('assistant.details.context-window.tool-activity')).not.toBeNull();
        }),
      );
      yield* Effect.promise(() => context.close());
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('computeContextWindow reconciles provider usage and trims history before the latest summary', () => {
    const preCompaction = Message.make({
      sender: { role: 'assistant' },
      blocks: [
        {
          _tag: 'toolResult',
          toolCallId: 'old',
          name: 'read',
          result: 'x'.repeat(40_000),
          providerExecuted: false,
        },
      ],
    });
    const summary = Message.make({
      sender: { role: 'assistant' },
      blocks: [{ _tag: 'summary', content: 'Earlier turns inspected the project.' }],
    });
    const turnUser = Message.make({
      sender: { role: 'user' },
      blocks: [{ _tag: 'text', text: 'What is left?' }],
    });
    const turnAssistant = Message.make({
      sender: { role: 'assistant' },
      blocks: [
        { _tag: 'text', text: 'One task remains.' },
        { _tag: 'stats', usage: { inputTokens: 4_000, outputTokens: 100, cacheReadTokens: 3_200 } },
      ],
    });

    const trimmed = computeContextWindow({
      model: Model.gemini4Carbon.id,
      instructions: ['Be concise.'],
      skills: [{ text: 'Skill body' }],
      objects: ['- org.dxos.type.project echo://space/1 "DXOS"'],
      messages: [preCompaction, summary, turnUser, turnAssistant],
    });

    expect(trimmed.contextWindow).toBe(1_048_576);
    expect(trimmed.usedTokens).toBe(4_100);
    expect(trimmed.freeTokens).toBe(1_048_576 - 4_100);
    expect(trimmed.cachedTokens).toBe(3_200);
    expect(trimmed.segments.reduce((sum, segment) => sum + segment.tokens, 0)).toBe(trimmed.usedTokens);
    expect(trimmed.segments.find((segment) => segment.id === 'tools')).toBeUndefined();
  });

  test('computeContextWindow counts the last turns a summary leaves whole, tool results included', () => {
    const turn = (label: string) => [
      Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: `ask ${label}` }] }),
      Message.make({
        sender: { role: 'tool' },
        blocks: [
          {
            _tag: 'toolResult',
            toolCallId: label,
            name: 'read',
            result: 'word '.repeat(1_000),
            providerExecuted: false,
          },
          // Measured the prompt before the summary, so it says nothing of the one after it.
          { _tag: 'stats', usage: { inputTokens: 900_000, outputTokens: 100, cacheReadTokens: 800_000 } },
        ],
      }),
    ];
    const summary = Message.make({
      sender: { role: 'assistant' },
      blocks: [{ _tag: 'summary', content: 'Earlier turns.' }],
    });
    const toolTokens = (turns: number) => {
      const messages = [...Array.from({ length: turns }, (_, index) => turn(`${index}`)).flat(), summary];
      const { toolActivityTokens, cachedTokens } = computeContextWindow({ messages });
      expect(cachedTokens).toBeUndefined();
      return toolActivityTokens;
    };
    expect(toolTokens(6)).toBeGreaterThan(5_000);
    expect(toolTokens(12)).toBe(toolTokens(6));
  });

  test('computeContextWindow shows a cache that served nothing, and nothing when the provider did not report it', () => {
    const cachedTokens = (...usages: ContentBlock.Stats['usage'][]) =>
      computeContextWindow({
        messages: usages.map((usage) =>
          Message.make({ sender: { role: 'assistant' }, blocks: [{ _tag: 'stats', usage }] }),
        ),
      }).cachedTokens;
    expect(cachedTokens({ inputTokens: 4_000, outputTokens: 100, cacheReadTokens: 0 })).toBe(0);
    expect(cachedTokens({ inputTokens: 4_000, outputTokens: 100 })).toBeUndefined();
    // The last call counts, also when it reports no input total.
    const earlier = { inputTokens: 4_000, outputTokens: 100, cacheReadTokens: 3_000 };
    expect(cachedTokens(earlier, { inputTokens: 0, outputTokens: 100, cacheReadTokens: 0 })).toBe(0);
  });
});
