//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';

import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Annotation, Database, Filter, Obj } from '@dxos/echo';
import { EntityId } from '@dxos/keys';
import { ContentBlock } from '@dxos/types';

import { AssistantOperation } from '#types';

import { ChatNotFoundError, TurnFailedError } from '../errors.ts';

/** Tells a prompt sent here from every other message of the chat, so its caller gets the answer to it alone. */
const SubmissionAnnotation = Annotation.make({ id: 'org.dxos.assistant.submission', schema: Schema.String });

/** How often the chat is asked whether the prompt has reached it. */
const FIND_INTERVAL = '250 millis';

const handler: Operation.WithHandler<typeof AssistantOperation.SendToSession> = AssistantOperation.SendToSession.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ session, prompt, event }) {
      const [chat] = yield* Database.query(Filter.id(session)).run;
      if (!chat || !Obj.instanceOf(Agent.Session, chat)) {
        return yield* Effect.fail(new ChatNotFoundError({ context: { session } }));
      }
      const feed = yield* Database.load(chat.feed);
      const submission = EntityId.random();
      const loadSubmissions = Effect.map(TrajectoryStore.messages(feed), (messages) =>
        messages.flatMap(({ id, properties }) =>
          Option.toArray(Annotation.getDictionary(properties ?? {}, SubmissionAnnotation)).map((value) => ({
            id,
            value,
          })),
        ),
      );
      const findSubmitted = Effect.map(loadSubmissions, (submissions) =>
        submissions.find(({ value }) => value === submission),
      );
      const sent = Agent.sendEvent(
        {
          target: { kind: 'session', session: chat },
          content: event ? [ContentBlock.Text.make({ text: prompt, disposition: 'synthetic' })] : prompt,
          annotations: Annotation.buildDictionary((dictionary) =>
            Annotation.setDictionary(dictionary, SubmissionAnnotation, submission),
          ),
        },
        { wait: true },
      );
      const answered = findSubmitted.pipe(
        Effect.repeat({ until: (submitted) => submitted !== undefined, schedule: Schedule.spaced(FIND_INTERVAL) }),
        Effect.flatMap((submitted) => (submitted ? TrajectoryStore.waitForAnswer(feed, submitted.id) : Effect.never)),
        Effect.flatMap((end) =>
          end === 'failed' ? Effect.fail(new TurnFailedError({ context: { session } })) : Effect.void,
        ),
      );
      // The agent's process does not settle while an alarm is set, however far off, so the end of the turn counts too.
      yield* Effect.raceFirst(sent, answered);
      const submissions = yield* loadSubmissions;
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
