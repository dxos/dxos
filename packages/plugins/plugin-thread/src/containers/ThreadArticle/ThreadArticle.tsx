//
// Copyright 2023 DXOS.org
//

import React, { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Filter, Obj, Query, Ref } from '@dxos/echo';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import { useIdentity, useMembers } from '@dxos/halo-react';
import { log } from '@dxos/log';
import { getSpace } from '@dxos/react-client/echo';
import { type ThreadContentProps } from '@dxos/react-ui-thread';
import * as Panel from '@dxos/react-ui/Panel';
import * as Util from '@dxos/react-ui/Util';
import { Message, Thread } from '@dxos/types';

import { MessageThread } from '#components';
import { useChatMenu, useStatus } from '#hooks';
import { ThreadOperation } from '#types';

export type ThreadArticleProps = Util.ThemedClassName<
  {
    thread: Thread.Thread;
    context?: Obj.Unknown;
    autoFocus?: boolean;
  } & Pick<ThreadContentProps, 'current'>
>;

const NO_FEED = Query.select(Filter.type(Message.Message));

/**
 * Renders a {@link Thread} as a chat: appends new messages to the thread's feed. Used for comment threads and the
 * meeting in-call chat.
 */
export const ThreadArticle = Util.composable<HTMLDivElement, ThreadArticleProps>(
  ({ thread, context, autoFocus, current, ...props }, forwardedRef) => {
    // Members and presence are space-scoped; a thread outside a space has nothing to resolve against.
    const space = getSpace(thread);
    const id = Obj.getURI(thread);
    const identity = useIdentity()!;
    const members = useMembers(space?.id);
    const activity = useStatus(space, id);
    const { invokePromise } = Hooks.useOperationInvoker();
    const chatMenu = useChatMenu({ db: space?.db, members, identity, subject: context ?? thread });

    const feed = useResolveRef(thread.feed);
    const feedMessages = useQuery(feed ? space?.db : undefined, feed ? Thread.messagesQuery(feed) : NO_FEED);
    const messages = useMemo(() => Thread.sortMessages(feedMessages), [feedMessages]);

    const handleSend = (text: string, original?: Message.Message) => {
      if (!feed || !space) {
        return false;
      }
      const appended = space.db.appendToFeed(feed, [
        Obj.make(Message.Message, {
          created: new Date().toISOString(),
          sender: { identityDid: identity.did },
          blocks: [{ _tag: 'text', text }],
          ...(original && { parentMessage: original.id }),
          properties: context ? { context: Ref.make(context) } : undefined,
        }),
      ]);
      // Only once stored, so that no alert leads to a message that is not there.
      void appended
        .then(() =>
          invokePromise(ThreadOperation.SendMessageAlerts, {
            subject: Ref.make(context ?? thread),
            text,
            repliedTo: original?.sender.identityDid,
          }),
        )
        .catch((error) => log.catch(error));
      return true;
    };

    const handleReply = (messageId: string, text: string) =>
      handleSend(
        text,
        messages.find(({ id }) => id === messageId),
      );

    if (!space) {
      return null;
    }

    return (
      <Panel.Root>
        <Panel.Header></Panel.Header>
        <Panel.Body asChild>
          <MessageThread
            {...Util.composableProps(props)}
            {...chatMenu}
            id={id}
            identity={identity}
            members={members}
            messages={messages}
            activity={activity}
            onSend={handleSend}
            onMessageReply={handleReply}
            autoFocus={autoFocus}
            current={current}
            ref={forwardedRef}
          />
        </Panel.Body>
      </Panel.Root>
    );
  },
);

ThreadArticle.displayName = 'ThreadArticle';
