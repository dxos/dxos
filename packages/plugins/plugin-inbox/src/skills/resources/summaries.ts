//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

import { SUMMARY_PROMPT } from '../../operations/summarize/summary-prompt.ts';

/**
 * The Inbox skill's `summaries` resource: how a script summarizes mail with the prompt the mailbox's own summarizer
 * uses, and saves the result where the mailbox shows it. The script writes the thread grouping and transcript itself.
 */
export const SUMMARIES = trim`
  # Summaries of email

  How a pipeline script writes summaries the mailbox shows. Give the model the prompt below word for word: it is
  the one the mailbox's own summarizer uses. Write the rest (grouping messages into threads, the transcript) in the
  script.

  - A summary covers a conversation (a thread), not one message: summarizing each reply alone repeats the same
    question and never says where the exchange stands. Messages with the same \`threadId\` are one conversation; a
    message with none is its own.
  - It is filed under the thread's newest message with the Add summary operation, which skips a message that
    already has one. A later reply makes a new newest message, so the next run summarizes the thread again.
  - The model gets the prompt, then the thread's subject, its message count and a transcript, oldest message first,
    with each message's sender, date and text. Save the model's text trimmed, as it is.

  A stage that summarizes the conversations a contact takes part in, for a pipeline over the mailbox's messages:

  \`\`\`js
  import AddSummary from 'dxn:org.dxos.operation.inbox.addSummary' with { type: 'dx-operation' };
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import { AiService } from '@dxos/ai';
  import { normalizeEmail } from '@dxos/extractor-lib';

  const SUMMARY_PROMPT = ${JSON.stringify(SUMMARY_PROMPT)};

  // Each conversation, oldest message first, keyed by thread.
  const threads = new Map();
  for (const message of messages) {
    const key = message.threadId ?? message.id;
    threads.set(key, [...(threads.get(key) ?? []), message]);
  }
  for (const thread of threads.values()) {
    thread.sort((left, right) => Date.parse(left.created) - Date.parse(right.created));
  }
  const threadOf = (message) => threads.get(message.threadId ?? message.id);

  // The conversation as the model reads it; each body is capped so a long exchange still fits.
  const transcript = (thread) =>
    thread
      .map((item) =>
        [
          \`FROM: \${item.sender?.name ?? ''} <\${item.sender?.email ?? ''}>\`,
          \`DATE: \${item.created}\`,
          '',
          Message.extractText(item).slice(0, 2000),
        ].join('\\n'),
      )
      .join('\\n\\n---\\n\\n');

  // The senders who are contacts; a contacts stage earlier in the chain adds the ones it saves.
  const contacts = new Set(
    (yield* Database.query(Filter.type(Person)).run).flatMap((person) =>
      (person.emails ?? []).map((email) => normalizeEmail(email.value)),
    ),
  );

  const summarize = Stage.map('summarize', (message) =>
    Effect.gen(function* () {
      const thread = threadOf(message);
      const isContact = (item) => contacts.has(normalizeEmail(item.sender?.email) ?? '');
      if (thread.at(-1).id !== message.id || !thread.some(isContact)) {
        return message;
      }
      const subject = thread.map((item) => item.properties?.subject).find(Boolean) ?? '(none)';
      const prompt = \`\${SUMMARY_PROMPT}\\n\\nSUBJECT: \${subject}\\nMESSAGES: \${thread.length}\\n\\n\${transcript(thread)}\`;
      const { text } = yield* LanguageModel.generateText({ prompt }).pipe(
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

  \`Message\` is \`@dxos/types\`'s. To check the summaries the stage wrote, open a thread in the mailbox: its summary
  is the first thing it shows.
`;
