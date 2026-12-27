//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { Database, Obj } from '@dxos/echo';
import { DraftMessage, type Message } from '@dxos/types';

import * as Confidence from './Confidence.ts';
import { StageError } from './errors.ts';
import type * as Support from './Support.ts';

/** The parts of a message a reply is built from. */
export type Replied = Pick<Support.Item, 'id' | 'subject' | 'created' | 'threadId' | 'sender'>;

/** Reply subject: prefixed once, never stacking `Re:`. */
export const replySubject = (subject: string): string =>
  /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;

/** The reply's text: the passage relied on, then the document and section it came from. */
export const replyBody = (name: string | undefined, citation: Support.Citation): string =>
  [
    `Hi ${name?.split(' ')[0] ?? 'there'},`,
    citation.quote,
    `Source: [${citation.title}: ${citation.heading}](${citation.document})`,
  ].join('\n\n');

export type WriteProps = {
  /** URI of the mailbox or channel the draft is filed against. */
  readonly target: string;
  readonly message: Replied;
  readonly question: string;
  readonly citation: Support.Citation;
};

/** Writes a draft reply that quotes the cited passage. The draft is dated from the message, so a re-run dates it the same. */
export const write = ({
  target,
  message,
  question,
  citation,
}: WriteProps): Effect.Effect<Message.Message, StageError, Database.Service> =>
  Effect.gen(function* () {
    const { db } = yield* Database.Service;
    return yield* Effect.try({
      try: () =>
        db.add(
          DraftMessage.make({
            created: message.created,
            sender: { role: 'assistant', name: 'Support' },
            parentMessage: message.id,
            threadId: message.threadId ?? message.id,
            blocks: [{ _tag: 'text', text: replyBody(message.sender.name, citation) }],
            properties: {
              mailbox: target,
              ...(message.sender.email ? { to: message.sender.email } : {}),
              subject: replySubject(message.subject),
              question,
            },
          }),
        ),
      catch: (cause) => new StageError({ message: 'The draft could not be written.', cause }),
    });
  });

export type ResponderOptions = Confidence.DecideOptions & {
  /** URI of the mailbox or channel drafts are filed against. */
  readonly target: string;
};

/**
 * A responder for the respond stage: answers a question when a passage covers it (see `decide`) with a draft that
 * quotes the passage, and writes nothing when the question is left for a person.
 */
export const responder =
  ({ target, ...options }: ResponderOptions) =>
  ({
    message,
    question,
    evidence,
  }: {
    message: Replied;
    question: string;
    evidence: readonly Support.Evidence[];
  }): Effect.Effect<{ decision: Support.Decision; draft?: string }, StageError, Database.Service> =>
    Effect.gen(function* () {
      const decision = Confidence.decide({ kind: 'question', evidence }, options);
      if (decision.kind === 'task') {
        return { decision };
      }
      const draft = yield* write({ target, message, question, citation: decision.citations[0] });
      return { decision, draft: Obj.getURI(draft) };
    });
