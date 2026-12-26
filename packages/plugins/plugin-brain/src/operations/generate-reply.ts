//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter, Obj } from '@dxos/echo';
import { Fact, MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { forgetDeleted } from '@dxos/pipeline-conversation';
import { isMention, normalizeEntityId } from '@dxos/pipeline-rdf';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as ReplyGeneration from '@dxos/plugin-inbox/ReplyGeneration';
import { DraftMessage, Message } from '@dxos/types';
import { trim } from '@dxos/util';

import { BrainOperation } from '#types';

/** Raised when the LLM reply generation fails (provider error or timeout). */
export class GenerateReplyError extends Data.TaggedClass('GenerateReplyError')<{ cause: unknown }> {}

const handler: Operation.WithHandler<typeof BrainOperation.GenerateReply> = BrainOperation.GenerateReply.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ mailbox: mailboxRef, message }) {
      const mailbox = yield* Database.load(mailboxRef);
      if (!Mailbox.instanceOf(mailbox) || !Obj.instanceOf(Message.Message, message)) {
        return { subject: '', body: '' };
      }
      // Degrade to an empty draft on generation failure so the toolbar action always yields a draft.
      return yield* generateReply({ mailbox, message }).pipe(
        Effect.catchTag('GenerateReplyError', () => Effect.succeed({ subject: '', body: '' })),
      );
    }),
  ),
);

export default handler;

const GENERATE_MODEL = 'com.anthropic.model.claude-haiku-4-5.default';

/** Reply subject: prefix once, never stacking `Re:`. */
export const replySubject = (subject: string | undefined): string => {
  const base = (subject ?? '').replace(/^(\s*re:\s*)+/i, '').trim();
  return base.length > 0 ? `Re: ${base}` : 'Re:';
};

const normalizeSubject = (subject: string | undefined): string =>
  (subject ?? '')
    .replace(/^(\s*re:\s*)+/i, '')
    .trim()
    .toLowerCase();

const senderLabel = (message: Message.Message): string | undefined =>
  message.sender.name ?? message.sender.email?.split('@')[0];

const factLine = (fact: Fact.Fact): string => {
  const term = (value: Fact.Term) => (value.kind === 'entity' ? (value.label ?? value.entity) : value.literal);
  const { subject, predicate, object } = fact.assertion;
  return `- ${term(subject)} — ${predicate} — ${term(object)} (${fact.factuality.value}, ${fact.recordedAt.slice(0, 10)})`;
};

const generatePrompt = (options: { thread: string; facts: string; sender: string }): string => trim`
  Draft a reply to the email thread below, addressed to ${options.sender}.
  ${options.facts.length > 0 ? 'Use the known facts where relevant, hedging non-certain ones (factuality codes: CT certain, PR probable, PS possible; trailing "-" means negated).' : ''}
  ${ReplyGeneration.INSTRUCTIONS}

  ${options.facts.length > 0 ? `Known facts about the participants:\n${options.facts}\n` : ''}
  Thread (oldest first):
  ${options.thread}
`;

/**
 * Drafts a grounded reply: gathers the message's thread (same normalized subject) from the mailbox
 * feed, looks up facts about the participants in the space fact store, and prompts the LLM for a
 * reply body. Accepts either the message to reply to or a reply draft (resolved via `inReplyTo`).
 * Fact lookup degrades to none on store failure — a reply can always be drafted; LLM failure surfaces
 * as a typed {@link GenerateReplyError} so callers can recover (e.g. fall back to an empty draft).
 * Named export so the flow is unit-testable without the operation runtime.
 */
export const generateReply = (options: {
  readonly mailbox: Mailbox.Mailbox;
  readonly message: Message.Message;
}): Effect.Effect<
  { subject: string; body: string },
  GenerateReplyError,
  MemoryService.MemoryService | AiService.AiService | Database.Service
> =>
  Effect.gen(function* () {
    const { mailbox } = options;

    const feed = yield* Database.load(mailbox.feed).pipe(Effect.orDie);
    const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run.pipe(
      Effect.orElseSucceed((): Message.Message[] => []),
    );

    // A draft reply resolves to the feed message it replies to (via its threading header); a feed
    // message is the reply target itself.
    const message = DraftMessage.instanceOf(options.message)
      ? messages.find(
          (candidate) =>
            candidate.properties?.messageId !== undefined &&
            candidate.properties.messageId === options.message.properties?.inReplyTo,
        )
      : options.message;
    if (!message) {
      return { subject: replySubject(options.message.properties?.subject), body: '' };
    }

    // Thread context: feed messages sharing the normalized subject, oldest first, bounded.
    const subjectKey = normalizeSubject(message.properties?.subject);
    const thread = messages
      .filter((candidate) => normalizeSubject(candidate.properties?.subject) === subjectKey)
      .sort((left, right) => Date.parse(left.created) - Date.parse(right.created))
      .slice(-BrainOperation.DEFAULT_GENERATE_REPLY_THREAD_LIMIT);
    const threadText = (thread.length > 0 ? thread : [message])
      .map((entry) => `From: ${entry.sender.name ?? entry.sender.email ?? 'unknown'}\n${Message.extractText(entry)}`)
      .join('\n---\n');

    // Facts about the participants (sender + thread senders), deduped, bounded. Advisory: a failing
    // store must not block drafting, and one that could not forget deleted messages is not read.
    const memory = yield* MemoryService.MemoryService;
    const current = yield* forgetDeleted().pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false),
    );
    const participants = current
      ? [...new Set([senderLabel(message), ...thread.map(senderLabel)].filter((label) => label !== undefined))]
      : [];
    const factsById = new Map<string, Fact.Fact>();
    for (const participant of participants) {
      const facts = yield* memory
        .query(MemoryQuery.facts({ entity: Fact.EntityKey.make(normalizeEntityId(participant)) }))
        .pipe(Effect.orElseSucceed((): readonly Fact.Fact[] => []));
      for (const fact of facts.filter((fact) => !isMention(fact))) {
        factsById.set(fact.id, fact);
      }
    }
    const facts = [...factsById.values()].slice(0, BrainOperation.DEFAULT_GENERATE_REPLY_FACT_LIMIT);

    const prompt = generatePrompt({
      thread: threadText,
      facts: facts.map(factLine).join('\n'),
      sender: message.sender.name ?? message.sender.email ?? 'the sender',
    });
    const body = yield* LanguageModel.generateText({ prompt }).pipe(
      Effect.provide(AiService.languageModel(GENERATE_MODEL).pipe(Layer.orDie)),
      Effect.timeout('30 seconds'),
      Effect.map((response) => response.text),
      Effect.catch((cause) => Effect.fail(new GenerateReplyError({ cause }))),
    );

    return { subject: replySubject(message.properties?.subject), body };
  });
