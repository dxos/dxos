//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { Principal } from '@dxos/permission';
import { ContentBlock } from '@dxos/types';

import { AssistantOperation } from '#types';

import { ChatNotSpecifiedError } from '../errors.ts';

const handler: Operation.WithHandler<typeof AssistantOperation.RunPromptInChat> =
  AssistantOperation.RunPromptInChat.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ chat, companionTo, prompt, context, disposition, thread, wait, withhold }) {
        const target: Agent.EventTarget | undefined = chat
          ? { kind: 'session', session: chat, ...(thread ? { thread } : {}) }
          : companionTo && { kind: 'object', object: companionTo };
        // The restriction goes on the process of a chat the caller names, so it cannot be put on one still to be found.
        if (!target || (withhold && !chat)) {
          return yield* Effect.fail(new ChatNotSpecifiedError());
        }
        if (chat && withhold) {
          yield* Agent.open(chat, {
            authority: { principal: Principal.make(Obj.getURI(chat)), grants: [], withhold },
          });
        }
        yield* Agent.sendEvent(
          {
            target,
            // A plain string is submitted as-is so the default path keeps its existing shape; a stated disposition or
            // context needs the block form, which is the only place it can be carried.
            content:
              disposition === undefined && context === undefined
                ? prompt
                : [
                    ...(context === undefined
                      ? []
                      : [ContentBlock.Text.make({ text: context, disposition: 'synthetic' })]),
                    ContentBlock.Text.make({ text: prompt, disposition }),
                  ],
          },
          { wait },
        );
      }),
    ),
  );

export default handler;
