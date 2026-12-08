//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/**
 * The Inbox skill's `summaries` resource: how a script summarizes mail with the prompt and thread grouping
 * `@dxos/extractor-lib` already holds, and saves the result where the mailbox shows it.
 */
export const SUMMARIES = trim`
  # Summaries of email

  How a pipeline script writes summaries the mailbox shows. The prompt and the thread grouping are in
  \`@dxos/extractor-lib\`; use them rather than writing your own prompt.

  - A summary covers a conversation (a thread), not one message: summarizing each reply alone repeats the same
    question and never says where the exchange stands.
  - It is filed under the thread's newest message with the Add summary operation, which skips a message that
    already has one. A later reply makes a new newest message, so the next run summarizes the thread again.
  - \`threadSummaryPrompt(thread)\` gives the model the subject, each sender and the transcript, and asks for one or
    two plain sentences with no preamble or heading. Save the model's text trimmed, as it is.

  A stage that summarizes the conversations a contact takes part in, for a pipeline over the mailbox's messages:

  \`\`\`js
  import AddSummary from 'dxn:org.dxos.operation.inbox.addSummary' with { type: 'dx-operation' };
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import { AiService } from '@dxos/ai';
  import { groupThreads, normalizeEmail, threadSubject, threadSummaryPrompt } from '@dxos/extractor-lib';

  // Each message's conversation, so a stage over messages can summarize the whole thread once.
  const threads = new Map();
  for (const thread of groupThreads(messages)) {
    for (const message of thread) {
      threads.set(message.id, thread);
    }
  }
  // The senders who are contacts; a contacts stage earlier in the chain adds the ones it saves.
  const contacts = new Set(
    (yield* Database.query(Filter.type(Person)).run).flatMap((person) =>
      (person.emails ?? []).map((email) => normalizeEmail(email.value)),
    ),
  );

  const summarize = Stage.map('summarize', (message) =>
    Effect.gen(function* () {
      const thread = threads.get(message.id);
      const isContact = (item) => contacts.has(normalizeEmail(item.sender?.email) ?? '');
      if (threadSubject(thread).id !== message.id || !thread.some(isContact)) {
        return message;
      }
      const { text } = yield* LanguageModel.generateText({ prompt: threadSummaryPrompt(thread) }).pipe(
        Effect.provide(AiService.languageModel('com.anthropic.model.claude-haiku-4-5.default').pipe(Layer.orDie)),
      );
      const { added } = yield* Operation.invoke(
        AddSummary,
        { mailbox: Ref.make(mailbox), message: message.id, text: text.trim() },
        { spaceId: yield* Database.spaceId },
      );
      if (added) {
        yield* Stage.created();
      }
      return message;
    }),
  );
  \`\`\`

  To check the summaries the stage wrote, open a thread in the mailbox: its summary is the first thing it shows.
`;
