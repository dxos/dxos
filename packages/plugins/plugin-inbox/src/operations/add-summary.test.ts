//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { TagIndex } from '@dxos/schema';
import { Message } from '@dxos/types';

import { InboxOperationHandlerSet } from '#operations';
import { InboxOperation, Mailbox } from '#types';

const TestLayer = AssistantTestLayer({
  operationHandlers: InboxOperationHandlerSet.handlers,
  types: [Feed.Feed, Mailbox.Mailbox, Message.Message, TagIndex.TagIndex],
  disableLlmMemoization: true,
});

describe('AddSummary operation', () => {
  it.effect(
    'keeps a message to its first summary unless replace is set',
    Effect.fnUntraced(
      function* ({ expect }) {
        const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
        const { id: message } = Message.make({ sender: {}, blocks: [{ _tag: 'text', text: 'Hello.' }] });
        const add = (text: string, replace?: boolean) =>
          Operation.invoke(InboxOperation.AddSummary, { mailbox: Ref.make(mailbox), message, text, replace });

        expect(yield* add('First.')).toEqual({ added: true });
        expect(yield* add('Second.')).toEqual({ added: false });
        expect(yield* add('Third.', true)).toEqual({ added: true });

        const annotations = mailbox.annotations?.target;
        const summaries = annotations ? yield* Feed.query(annotations, Filter.type(Message.Message)).run : [];
        // A feed query does not promise append order.
        expect(summaries.map(Mailbox.getSummaryText).sort()).toEqual(['First.', 'Third.']);
        expect(Mailbox.summaryIndex(summaries).get(message)).toBe('Third.');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
