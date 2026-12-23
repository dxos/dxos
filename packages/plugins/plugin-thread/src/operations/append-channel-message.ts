//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Ref } from '@dxos/echo';
import { Message } from '@dxos/types';

import { ChannelBackend, ThreadOperation } from '#types';

const handler: Operation.WithHandler<typeof ThreadOperation.AppendChannelMessage> =
  ThreadOperation.AppendChannelMessage.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ channel, sender, text, parentMessage }) {
        const provider = yield* ChannelBackend.getProvider(channel);

        const message = Message.make({
          sender,
          ...(parentMessage && { parentMessage }),
          blocks: [{ _tag: 'text', text }],
        });
        yield* provider.send(channel, message);
        // Scheduled, so that a slow relay does not hold up the message.
        yield* Operation.schedule(ThreadOperation.SendMentionAlerts, { subject: Ref.make(channel), text });
      }),
    ),
  );

export default handler;
