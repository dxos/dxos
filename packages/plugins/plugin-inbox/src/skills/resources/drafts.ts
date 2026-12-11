//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

import { ReplyGeneration } from '#types';

/**
 * The Inbox skill's `drafts` resource: which conversations get a reply draft, and how a script writes one with the
 * instructions the reply generator uses and saves it where the thread shows it.
 */
export const DRAFTS = trim`
  # Reply drafts

  How a pipeline script drafts replies the user can review and send. Give the model the instructions below word for
  word: they are the ones the app's own reply generator uses.

  - Draft a reply to a conversation, not to each message: only when its newest message is from a contact (a person
    the space already has) and asks the user something. A thread the sender has since settled ("Paid, thanks!") needs
    no reply, even though its earlier message asked.
  - The model gets who the reply is to, the instructions, then the conversation's transcript, oldest message first.
    It answers with the reply body alone, grounded in the thread, with no subject line or placeholders.
  - Save it with the Draft email operation, passing the message answered as \`replyTo\`: the draft then joins the
    thread, addressed to the sender with a \`Re:\` subject. Leave \`to\` and \`subject\` empty to take those defaults.
  - A draft is not sent. Skip a message that already has a reply draft: drafts are Messages in the space (not the
    mailbox feed) whose \`parentMessage\` is the message's id. A forward draft names its message too; its subject
    starts with \`Fwd:\`, so it does not count.

  A reply is follow-up work: put the stage after the filter that keeps the emails asking the user something (a
  routine that files follow-ups already has one), so it drafts only for those and does not test for a question
  itself. A stage that drafts replies, placed after that filter:

  \`\`\`js
  import DraftEmail from 'dxn:org.dxos.operation.inbox.draftEmail' with { type: 'dx-operation' };
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import { AiService } from '@dxos/ai';
  import { normalizeEmail } from '@dxos/extractor-lib';

  const REPLY_INSTRUCTIONS = ${JSON.stringify(ReplyGeneration.INSTRUCTIONS)};

  // Messages that already have a reply draft, so a second run writes no second one; a forward draft is not a reply.
  const drafted = new Set(
    (yield* Database.query(Filter.type(Message.Message)).run)
      .filter((draft) => draft.parentMessage && !/^fwd?:/i.test(draft.properties?.subject ?? ''))
      .map((draft) => draft.parentMessage),
  );

  const draftReply = Stage.map('draft-reply', (message) =>
    Effect.gen(function* () {
      const thread = threadOf(message);
      if (thread.at(-1).id !== message.id || drafted.has(message.id)) {
        return message;
      }
      const contacts = yield* contactEmails;
      if (!contacts.has(normalizeEmail(message.sender?.email) ?? '')) {
        return message;
      }
      const prompt = [
        \`Draft a reply to the email thread below, addressed to \${message.sender.name ?? message.sender.email}.\`,
        REPLY_INSTRUCTIONS,
        '',
        'Thread (oldest first):',
        transcript(thread),
      ].join('\\n');
      const { text } = yield* LanguageModel.generateText({ prompt }).pipe(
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

  \`threadOf\`, \`transcript\` and \`contactEmails\` are as in the \`summaries\` resource. To check the drafts, open a thread that
  ends in a question: the draft follows the message it answers.
`;
