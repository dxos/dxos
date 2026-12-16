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

describe('DraftEmail operation', () => {
  it.effect(
    'a reply draft joins the thread of the message it answers',
    Effect.fnUntraced(
      function* ({ expect }) {
        const mailbox = yield* Database.add(Mailbox.make({ name: 'me@example.com' }));
        const original = yield* Database.add(
          Message.make({
            sender: { name: 'Bob', email: 'bob@example.com' },
            threadId: 'thread-invoice',
            blocks: [{ _tag: 'text', text: 'Can you approve the invoice?' }],
            properties: { subject: 'Invoice' },
          }),
        );

        yield* Operation.invoke(InboxOperation.DraftEmail, {
          mailbox: Ref.make(mailbox),
          replyTo: Ref.make(original),
          to: '',
          subject: '',
          body: 'Approved.',
        });
        const messages = yield* Database.query(Filter.type(Message.Message)).run;
        const draft = messages.find((message) => message.id !== original.id);

        expect(draft?.threadId).toBe('thread-invoice');
        expect(draft?.parentMessage).toBe(original.id);
        expect(draft?.properties?.to).toBe('bob@example.com');
        expect(draft?.properties?.subject).toBe('Re: Invoice');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
