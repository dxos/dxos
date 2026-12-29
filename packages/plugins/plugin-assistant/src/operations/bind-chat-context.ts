//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Plugin from '@dxos/app-framework/Plugin';
import * as Operation from '@dxos/compute/Operation';

import { AssistantEvents, AssistantOperation } from '#types';

import { bindChatContext } from '../util/chat-context.ts';

const handler: Operation.WithHandler<typeof AssistantOperation.BindChatContext> =
  AssistantOperation.BindChatContext.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* (input) {
        // The providers activate on this event, and a chat is given its context before any event reaches its session.
        // Read optionally: a test or EDGE binds no plugin manager.
        const plugins = yield* Effect.serviceOption(Plugin.Service);
        if (Option.isSome(plugins)) {
          yield* plugins.value.activate(AssistantEvents.Start);
        }
        yield* bindChatContext(input);
      }),
    ),
  );

export default handler;
