//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { AiService } from '@dxos/ai';
import { Database, Filter } from '@dxos/echo';
import { isAutomatedSender, normalizeEmail, senderSignals } from '@dxos/extractor-lib';
import { Stage } from '@dxos/pipeline';
import { DraftMessage, Message } from '@dxos/types';
import { concat, trim } from '@dxos/util';

import { MODEL_HAIKU } from '../../model-policy.ts';
import { transcript } from './mail.ts';

/** How a drafted reply reads: the text the inbox's own reply generator gives the model (`ReplyGeneration.INSTRUCTIONS`). */
export const REPLY_INSTRUCTIONS = concat`
  Match the tone of the thread, be concise, and answer any questions the last message asks.
  Do not invent commitments or information that is not grounded in the thread or the facts.
  Respond with ONLY the reply body text — no subject line, no salutation placeholders like [Name].
`;

/** What the model answers, alone, for a thread that needs no reply. */
export const NO_REPLY = 'NO_REPLY';

const NEEDS_REPLY_PROMPT = trim`
  You write email replies for the owner of a mailbox. Write the owner's reply to the last email in the thread below.
  A question or request to the owner always gets a reply; when the thread does not hold the answer, the reply
  acknowledges it and says the owner will confirm. Only when the email needs no reply at all, because it settles the
  thread ("Paid, thanks!") or is a notice that expects no answer, answer ${NO_REPLY} and nothing else.
`;

/** A forward draft names its message too; its subject says it is not a reply. */
const isForward = (draft: Message.Message): boolean => /^fwd?:/i.test(draft.properties?.subject ?? '');

/**
 * The ids of the messages that already have a reply draft. Drafts are Messages in the space (not the mailbox's feed)
 * whose `parentMessage` is the message answered; no model is called.
 */
export const draftedMessages = (): Effect.Effect<Set<string>, never, Database.Service> =>
  Database.query(Filter.type(Message.Message)).run.pipe(
    Effect.map(
      (messages) =>
        new Set(
          messages.flatMap((draft) =>
            DraftMessage.instanceOf(draft) && draft.parentMessage !== undefined && !isForward(draft)
              ? [draft.parentMessage]
              : [],
          ),
        ),
    ),
  );

/**
 * Drafts a reply to each new message a person would reply to, with one model call per message, and hands the text to
 * `save` (which answers whether it stored a draft, e.g. with the inbox's Draft email operation). The model answers
 * {@link NO_REPLY} for a message that needs none. Skips, before calling the model: a message in `drafted` (one draft
 * per message), the owner's own mail, no-reply, automated, bulk and list mail, and a message the owner has already
 * answered later in its thread.
 */
export const drafts = <E, R>({
  threadOf,
  owner,
  drafted = new Set(),
  save,
  instructions = REPLY_INSTRUCTIONS,
  model = MODEL_HAIKU,
}: {
  /** From `InboxStage.threads`. */
  readonly threadOf: (message: Message.Message) => readonly Message.Message[];
  /** The owner's addresses, from `InboxStage.ownerAddresses`. */
  readonly owner: ReadonlySet<string>;
  /** From {@link draftedMessages}; the stage adds each message it drafts for. */
  readonly drafted?: Set<string>;
  readonly save: (message: Message.Message, reply: string) => Effect.Effect<boolean, E, R>;
  readonly instructions?: string;
  readonly model?: string;
}): Stage.Stage<Message.Message, Message.Message, E, R | AiService.AiService> =>
  Stage.map('draft-reply', (message: Message.Message) =>
    Effect.gen(function* () {
      const fromOwner = (item: Message.Message) => owner.has(normalizeEmail(item.sender?.email) ?? '');
      const thread = threadOf(message);
      // The thread up to the message answered, so a later message is not mistaken for the one replied to.
      const position = thread.findIndex((item) => item.id === message.id);
      const upTo = position < 0 ? [message] : thread.slice(0, position + 1);
      const answered = position >= 0 && thread.slice(position + 1).some(fromOwner);
      const sender = normalizeEmail(message.sender?.email);
      if (
        drafted.has(message.id) ||
        sender === undefined ||
        fromOwner(message) ||
        isAutomatedSender(sender, senderSignals(message)) ||
        answered
      ) {
        return message;
      }
      const prompt = [
        NEEDS_REPLY_PROMPT,
        `The reply is to ${message.sender?.name ?? sender}.`,
        instructions,
        '',
        'Thread (oldest first), ending with the email to reply to:',
        transcript(upTo),
      ].join('\n');
      const reply = yield* LanguageModel.generateText({ prompt }).pipe(
        Effect.provide(AiService.languageModel(model).pipe(Layer.orDie)),
        Effect.map(({ text }) => text.trim()),
        // One thread the model cannot read must not end the run; a later reply in it is drafted then.
        Effect.catch(() => Effect.succeed('')),
      );
      if (reply.length > 0 && !reply.includes(NO_REPLY) && (yield* save(message, reply))) {
        drafted.add(message.id);
        yield* Stage.created();
      }
      return message;
    }),
  );
