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
        // A restriction goes on the process of one chat and a thread belongs to one, so neither fits a chat to be found.
        if (!target || ((withhold || thread) && !chat)) {
          return yield* Effect.fail(new ChatNotSpecifiedError());
        }
        const db = companionTo && Obj.getDatabase(companionTo);
        // A session runs only once its chat is saved, and an unsaved one's companion is where it is saved.
        if (chat && companionTo && db && !Obj.getDatabase(chat)) {
          Agent.linkCompanion({ session: chat, subject: companionTo });
          db.add(chat);
          yield* Operation.invoke(AssistantOperation.SetCurrentChat, { companionTo, chat });
          yield* Effect.promise(() => db.flush());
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
