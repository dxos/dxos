//
// Copyright 2023 DXOS.org
//

import React, { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as PendingReply from '@dxos/app-toolkit/PendingReply';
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
import { useAgentName, useChatMenu, useNamedObjects, useSelectedMessage, useStatus } from '#hooks';
import { ThreadOperation } from '#types';

export type ThreadArticleProps = Util.ThemedClassName<
  {
    thread: Thread.Thread;
    context?: Obj.Unknown;
    /** The view a companion's selection is kept under. */
    attendableId?: string;
    autoFocus?: boolean;
  } & Pick<ThreadContentProps, 'current'>
>;

const NO_FEED = Query.select(Filter.type(Message.Message));

/**
 * Renders a {@link Thread} as a chat: appends new messages to the thread's feed. Used for comment threads and the
 * meeting in-call chat.
 */
export const ThreadArticle = Util.composable<HTMLDivElement, ThreadArticleProps>(
  ({ thread, context, attendableId, autoFocus, current, ...props }, forwardedRef) => {
    // Members and presence are space-scoped; a thread outside a space has nothing to resolve against.
    const space = getSpace(thread);
    const id = Obj.getURI(thread);
    const identity = useIdentity()!;
    const members = useMembers(space?.id);
    const activity = useStatus(space, id);
    const { invokePromise } = Hooks.useOperationInvoker();
    const agentName = useAgentName();
    const selected = useSelectedMessage(attendableId);
    const chatMenu = useChatMenu({ db: space?.db, members, identity, agentName, subject: context ?? thread });

    const feed = useResolveRef(thread.feed);
    const feedMessages = useQuery(feed ? space?.db : undefined, feed ? Thread.messagesQuery(feed) : NO_FEED);
    const messages = useMemo(() => Thread.sortMessages(feedMessages), [feedMessages]);
    const namedObjects = useNamedObjects(thread);
    const readOnly = ToolkitHooks.useReadOnly();
    ToolkitHooks.useSettleOverdue(messages, !readOnly);

    const handleSend = (text: string, original?: Message.Message) => {
      if (!feed || !space) {
        return false;
      }
      const message = Message.make({
        sender: { identityDid: identity.did },
        blocks: [{ _tag: 'text', text }],
        ...(original && { parentMessage: original.id }),
        properties: context ? { context: Ref.make(context) } : undefined,
      });
      const appended = space.db.appendToFeed(feed, [message]);
      // Only once stored, so that no alert leads to a message that is not there.
      void appended
        .then(() =>
          Promise.all([
            invokePromise(ThreadOperation.SendMessageAlerts, {
              subject: Ref.make(context ?? thread),
              text,
              repliedTo: original?.sender.identityDid,
            }),
            invokePromise(ThreadOperation.AnswerMention, {
              chat: Ref.make(thread),
              message: message.id,
              context: context && Ref.make(context),
            }),
          ]),
        )
        .catch((error) => log.catch(error));
      return true;
    };

    const handleReply = (messageId: string, text: string) =>
      handleSend(
        text,
        messages.find(({ id }) => id === messageId),
      );

    const handleReact = (messageId: string, emoji: string, active: boolean) => {
      if (feed && space) {
        void space.db
          .appendToFeed(feed, [
            Message.makeReaction({
              sender: { identityDid: identity.did },
              message: messageId,
              emoji,
              removed: !active,
            }),
          ])
          .catch((error) => log.catch(error));
      }
    };

    const handleUpdate = (messageId: string, text: string) => {
      const message = messages.find(({ id }) => id === messageId);
      if (message) {
        Message.setText(message, text);
      }
    };

    const handleDelete = (messageId: string) => {
      if (feed && space) {
        void space.db.removeFeedItemsByIds(feed, [messageId]).catch((error) => log.catch(error));
      }
    };

    const handleStop = (messageId: string) => {
      const message = messages.find(({ id }) => id === messageId);
      if (message) {
        PendingReply.stop(message);
      }
    };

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
            namedObjects={namedObjects}
            {...selected}
            activity={activity}
            onSend={handleSend}
            onMessageUpdate={handleUpdate}
            onMessageReply={handleReply}
            onMessageReact={handleReact}
            onMessageDelete={handleDelete}
            onMessageStop={handleStop}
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
