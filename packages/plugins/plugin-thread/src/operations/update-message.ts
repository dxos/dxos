//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { ChannelBackend, ThreadOperation } from '#types';

const handler: Operation.WithHandler<typeof ThreadOperation.UpdateMessage> = ThreadOperation.UpdateMessage.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ channel, message, text }) {
      const provider = yield* ChannelBackend.getProvider(channel);
      const update = yield* ChannelBackend.requireMember(provider, 'updateMessage');
      yield* update(channel, message, text);
    }),
  ),
);

export default handler;
