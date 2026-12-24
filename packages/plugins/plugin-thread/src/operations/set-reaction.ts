//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Message } from '@dxos/types';

import { ChannelBackend, ThreadOperation } from '#types';

const handler: Operation.WithHandler<typeof ThreadOperation.SetReaction> = ThreadOperation.SetReaction.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ channel, ...reaction }) {
      const provider = yield* ChannelBackend.getProvider(channel);
      yield* ChannelBackend.requireMember(provider, 'reactions');
      yield* provider.send(channel, Message.makeReaction(reaction));
    }),
  ),
);

export default handler;
