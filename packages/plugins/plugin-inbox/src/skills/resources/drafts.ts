//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/**
 * The Inbox skill's `drafts` resource: which conversations get a reply draft, and how a script writes one with the
 * reply prompt `@dxos/extractor-lib` already holds and saves it where the thread shows it.
 */
export const DRAFTS = trim`
  # Reply drafts

  How a pipeline script drafts replies the user can review and send. The prompt and the thread grouping are in
  \`@dxos/extractor-lib\`; use them rather than writing your own prompt.

  - Draft a reply to a conversation, not to each message: only when its newest message is from a contact (a person
    the space already has) and asks the user something. A thread the sender has since settled ("Paid, thanks!") needs
    no reply, even though its earlier message asked.
  - \`replyPrompt({ thread, sender })\` gives the model the conversation and asks for the reply body alone, grounded in
    the thread, with no subject line or placeholders.
  - Save it with the Draft email operation, passing the message answered as \`replyTo\`: the draft then joins the
    thread, addressed to the sender with a \`Re:\` subject. Leave \`to\` and \`subject\` empty to take those defaults.
  - A draft is not sent. Skip a message that already has one: drafts are Messages in the space (not the mailbox feed)
    whose \`parentMessage\` is the answered message's id.

  A reply is follow-up work: put the stage after the filter that keeps the emails asking the user something (a
  routine that files follow-ups already has one), so it drafts only for those and does not test for a question
  itself. A stage that drafts replies, placed after that filter:

  \`\`\`js
  import DraftEmail from 'dxn:org.dxos.operation.inbox.draftEmail' with { type: 'dx-operation' };
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import { AiService } from '@dxos/ai';
  import { groupThreads, normalizeEmail, replyPrompt, threadSubject } from '@dxos/extractor-lib';

  const threads = new Map();
  for (const thread of groupThreads(messages)) {
    for (const message of thread) {
      threads.set(message.id, thread);
    }
  }
  // Messages that already have a draft, so a second run writes no second one.
  const drafted = new Set(
    (yield* Database.query(Filter.type(Message.Message)).run).map((draft) => draft.parentMessage).filter(Boolean),
  );

  const draftReply = Stage.map('draft-reply', (message) =>
    Effect.gen(function* () {
      const thread = threads.get(message.id);
      const fromContact = contacts.has(normalizeEmail(message.sender?.email) ?? '');
      if (threadSubject(thread).id !== message.id || !fromContact || drafted.has(message.id)) {
        return message;
      }
      const { text } = yield* LanguageModel.generateText({
        prompt: replyPrompt({ thread, sender: message.sender.name ?? message.sender.email }),
      }).pipe(
        Effect.provide(AiService.languageModel('com.anthropic.model.claude-haiku-4-5.default').pipe(Layer.orDie)),
      );
      yield* Operation.invoke(
        DraftEmail,
        { mailbox: Ref.make(mailbox), replyTo: Ref.make(message), to: '', subject: '', body: text.trim() },
        { spaceId: yield* Database.spaceId },
      );
      drafted.add(message.id);
      yield* Stage.created();
      return message;
    }),
  );
  \`\`\`

  \`contacts\` is the set of contact emails, as in the \`summaries\` resource. To check the drafts, open a thread that
  ends in a question: the draft follows the message it answers.
`;
