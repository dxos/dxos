//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Ref } from '@dxos/echo';
import * as ThreadOperation from '@dxos/plugin-thread/ThreadOperation';
import { Channel } from '@dxos/types';

import { ConversationSkill } from '#skills';
import { AgentChannels } from '#types';

import { currentRequest, repliedIn } from './ensure-reply-sent.ts';

/** What the conversation is told. Fixed, since the error may be internal and the model may be what failed. */
export const NOTICE = 'Sorry, I could not finish that because something went wrong on my side. Please ask again.';

/** Deterministic, with no model call: posts {@link NOTICE} unless the request already replied in the conversation. */
const handler: Operation.WithHandler<typeof ConversationSkill.SendFailureNotice> =
  ConversationSkill.SendFailureNotice.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* () {
        const chat = yield* Agent.currentSession.pipe(Effect.orElseSucceed(() => undefined));
        const conversation = chat && AgentChannels.conversationOf(chat);
        if (!chat || !conversation) {
          return {};
        }
        if (yield* repliedIn(yield* currentRequest, chat, conversation.thread)) {
          return {};
        }

        const channels = yield* Database.query(Filter.type(Channel.Channel)).run.pipe(Effect.orDie);
        const channel = channels.find(({ id }) => id === conversation.channelId);
        if (!channel) {
          return {};
        }
        yield* Operation.invoke(ThreadOperation.SendToChannel, {
          channel: Ref.make(channel),
          thread: conversation.thread,
          text: NOTICE,
        });
        return {};
      }),
    ),
  );

export default handler;
