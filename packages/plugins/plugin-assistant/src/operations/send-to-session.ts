//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Annotation, Database, Filter, Obj } from '@dxos/echo';
import { EntityId } from '@dxos/keys';
import { ContentBlock } from '@dxos/types';

import { AssistantOperation } from '#types';

import { ChatNotFoundError } from '../errors.ts';

/** Tells a prompt sent here from every other message of the chat, so its caller gets the answer to it alone. */
const SubmissionAnnotation = Annotation.make({ id: 'org.dxos.assistant.submission', schema: Schema.String });

const handler: Operation.WithHandler<typeof AssistantOperation.SendToSession> = AssistantOperation.SendToSession.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ session, prompt, event }) {
      const [chat] = Obj.ID.isValid(session) ? yield* Database.query(Filter.id(session)).run : [];
      if (!chat || !Obj.instanceOf(Agent.Session, chat)) {
        return yield* Effect.fail(new ChatNotFoundError({ context: { session } }));
      }
      const submission = EntityId.random();
      yield* Agent.sendEvent(
        {
          target: { kind: 'session', session: chat },
          content: event ? [ContentBlock.Text.make({ text: prompt, disposition: 'synthetic' })] : prompt,
          annotations: Annotation.buildDictionary((dictionary) =>
            Annotation.setDictionary(dictionary, SubmissionAnnotation, submission),
          ),
        },
        { wait: true },
      );
      const feed = yield* Database.load(chat.feed);
      const submissions = (yield* TrajectoryStore.messages(feed)).flatMap(({ id, properties }) =>
        Option.toArray(Annotation.getDictionary(properties ?? {}, SubmissionAnnotation)).map((value) => ({
          id,
          value,
        })),
      );
      const submitted = submissions.find(({ value }) => value === submission);
      return {
        answer:
          submitted &&
          (yield* TrajectoryStore.answerTo(feed, submitted.id, { others: new Set(submissions.map(({ id }) => id)) })),
      };
    }),
  ),
);

export default handler;
