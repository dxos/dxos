//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { laneTag } from '@dxos/react-ui-assistant/types';
import { Message } from '@dxos/types';

import { formatTranscript } from './transcript.ts';

const getAuthor = (message: Message.Message) => (message.sender.role === 'user' ? 'Alice' : 'Assistant');

describe('formatTranscript', () => {
  test('puts each message under its author, in order', ({ expect }) => {
    const messages = [
      Message.make({ sender: 'user', blocks: [{ _tag: 'text', text: 'What is ECHO?' }] }),
      Message.make({ sender: 'assistant', blocks: [{ _tag: 'text', text: 'A database.\n\n- local-first' }] }),
    ];

    expect(formatTranscript(messages, { getAuthor })).toBe(
      '**Alice**\n\nWhat is ECHO?\n\n**Assistant**\n\nA database.\n\n- local-first',
    );
  });

  test('leaves out synthetic text and messages with no prose', ({ expect }) => {
    const messages = [
      Message.make({
        sender: 'user',
        blocks: [
          { _tag: 'text', text: 'Objects changed since the last turn.', disposition: 'synthetic' },
          { _tag: 'text', text: 'Summarize it.' },
        ],
      }),
      Message.make({
        sender: 'assistant',
        blocks: [{ _tag: 'toolCall', toolCallId: 't1', name: 'search', input: '{}', providerExecuted: false }],
      }),
      Message.make({ sender: 'assistant', blocks: [{ _tag: 'text', text: 'Done.' }] }),
    ];

    expect(formatTranscript(messages, { getAuthor })).toBe('**Alice**\n\nSummarize it.\n\n**Assistant**\n\nDone.');
  });

  test('leaves out lane cards', ({ expect }) => {
    const messages = [
      Message.make({ sender: 'assistant', blocks: [{ _tag: 'text', text: 'Done.' }] }),
      Message.make({ sender: 'assistant', blocks: [{ _tag: 'text', text: laneTag([]) }] }),
    ];

    expect(formatTranscript(messages, { getAuthor })).toBe('**Assistant**\n\nDone.');
  });

  test('keeps the indentation a message opens with', ({ expect }) => {
    const messages = [
      Message.make({ sender: 'assistant', blocks: [{ _tag: 'text', text: '    first()\n    second()' }] }),
    ];

    expect(formatTranscript(messages, { getAuthor })).toBe('**Assistant**\n\n    first()\n    second()');
  });
});
