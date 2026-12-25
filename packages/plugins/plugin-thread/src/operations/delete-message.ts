//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { ChannelBackend, ThreadOperation } from '#types';

const handler: Operation.WithHandler<typeof ThreadOperation.DeleteMessage> = ThreadOperation.DeleteMessage.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ channel, message }) {
      const provider = yield* ChannelBackend.getProvider(channel);
      const remove = yield* ChannelBackend.requireMember(provider, 'deleteMessage');
      yield* remove(channel, message);
    }),
  ),
);

export default handler;
