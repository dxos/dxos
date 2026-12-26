//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Obj } from '@dxos/echo';

import { AssistantOperation } from '#types';

import { ChatNotFoundError } from '../errors.ts';

const handler: Operation.WithHandler<typeof AssistantOperation.SendToSession> = AssistantOperation.SendToSession.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ session, prompt, event }) {
      const [chat] = Obj.ID.isValid(session) ? yield* Database.query(Filter.id(session)).run : [];
      if (!chat || !Obj.instanceOf(Agent.Session, chat)) {
        return yield* Effect.fail(new ChatNotFoundError({ context: { session } }));
      }
      const feed = yield* Database.load(chat.feed);
      const before = yield* TrajectoryStore.messageIds(feed);
      yield* Operation.invoke(AssistantOperation.RunPromptInChat, {
        chat,
        prompt,
        ...(event ? { disposition: 'synthetic' } : {}),
        wait: true,
      });
      return { answer: yield* TrajectoryStore.answerSince(feed, before) };
    }),
  ),
);

export default handler;
