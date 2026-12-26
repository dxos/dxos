//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useEffect, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as PendingReply from '@dxos/app-toolkit/PendingReply';
import { Obj } from '@dxos/echo';
import { matchesFilter } from '@dxos/echo-query';
import { useIdentity, useMembers } from '@dxos/halo-react';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import { getSpace } from '@dxos/react-client/echo';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import { useQueryFilter } from '@dxos/react-ui-query';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import { Channel, Message } from '@dxos/types';
import { type Label } from '@dxos/ui-types';

import { MessageThread } from '#components';
import {
  type ChatCommand,
  useAgentName,
  useChatMenu,
  useMessages,
  useNamedObjects,
  useSelectedMessage,
  useStatus,
} from '#hooks';
import { ChannelBackend, ThreadCapabilities, ThreadOperation } from '#types';

import { ThreadNamespace } from '../../namespace.ts';
import { findSender, getMessageMetadata } from '../../util.ts';

// Stable fallbacks so `useAtomValue` always receives an atom when plugin-calls isn't present.
const NOT_JOINED = Atom.make(false);
const NO_ROOM = Atom.make<string | undefined>(undefined);
const AVAILABLE = Atom.make<Label | undefined>(undefined);

export type ChannelArticleProps = AppSurface.ObjectArticleProps<
  Channel.Channel | undefined,
  {
    roomId?: string;
    fullscreen?: boolean;
    /** Always render the chat, even while in this channel's call (used by the in-call chat companion). */
    chatOnly?: boolean;
  }
>;

/**
 * Channel article: renders the channel chat inside a document panel. Messages
 * are read and written through the channel's backend provider (resolved by
 * `channel.backend.kind`), so the container is agnostic to where messages are
 * stored. Read-only state defaults to the provider's policy, or to "channel
 * carries foreign-key `Obj.Meta`" when the provider has none. When plugin-calls is present, a
 * "Start video call" action switches the article to the call surface and the chat moves to a companion.
 */
export const ChannelArticle = ({ role, subject: channel, attendableId, chatOnly }: ChannelArticleProps) => {
  const { t } = UiHooks.useTranslation(ThreadNamespace.key);
  const identity = useIdentity();
  const space = channel ? getSpace(channel) : undefined;
  const members = useMembers(space?.id);
  const id = channel ? Obj.getURI(channel) : undefined;
  const activity = useStatus(space, id);
  const { invokePromise } = Hooks.useOperationInvoker();

  const providers = Hooks.useCapabilities(ThreadCapabilities.ChannelBackend);
  const provider = channel ? ChannelBackend.resolveProvider(providers, channel.backend.kind) : undefined;
  const messages = useMessages(channel);
  const namedObjects = useNamedObjects(channel);
  const selected = useSelectedMessage(attendableId);
  const readOnly = channel ? (provider?.readOnly?.(channel) ?? Obj.getMeta(channel).keys.length > 0) : false;
  const hostReadOnly = ToolkitHooks.useReadOnly();
  ToolkitHooks.useSettleOverdue(messages, !readOnly && !hostReadOnly);

  const callProvider = Hooks.useCapabilities(CallsCapabilities.CallTransportProvider)[0];
  const callManager = Hooks.useCapabilities(CallsCapabilities.Manager)[0];
  const joined = useAtomValue(callManager?.joinedAtom ?? NOT_JOINED);
  const currentRoomId = useAtomValue(callManager?.roomIdAtom ?? NO_ROOM);
  // `chatOnly` (the in-call chat companion) keeps showing messages so the call lives only in the primary.
  const inThisCall = !!id && joined && currentRoomId === id;
  const showCall = inThisCall && !chatOnly;
  const showStartCall = !!callProvider && !inThisCall;
  const unavailableAtom = useMemo(
    () => (showStartCall ? callProvider?.makeUnavailable?.() : undefined) ?? AVAILABLE,
    [callProvider, showStartCall],
  );
  const unavailable = useAtomValue(unavailableAtom);
  const canStartCall = showStartCall && !unavailable;

  const handleStartCall = useCallback(async () => {
    if (!callProvider || !id) {
      return;
    }
    try {
      await callProvider.join(id);
    } catch (err) {
      // The provider shows the error; the menu action does not await this, so it must not reject.
      log.catch(err);
    }
  }, [callProvider, id]);

  const commands = useMemo<ChatCommand[]>(
    () =>
      canStartCall
        ? [
            {
              name: 'call',
              label: t('start-video-call.menu'),
              icon: 'ph--video-camera--regular',
              run: () => void handleStartCall(),
            },
          ]
        : [],
    [canStartCall, handleStartCall, t],
  );
  // The assistant writes its reply to the feed, so it is offered only where that is what holds the messages.
  const agentName = useAgentName();
  const chatMenu = useChatMenu({
    db: space?.db,
    members,
    identity: identity ?? undefined,
    agentName: channel?.backend.kind === Channel.FeedBackendKind ? agentName : undefined,
    subject: channel,
    commands,
  });

  const {
    debouncedText,
    debouncedFilter,
    applyText: applyFilterText,
    element: filterElement,
  } = useQueryFilter({
    db: space?.db,
    placeholder: t('channel-filter.placeholder'),
  });
  // Matched in memory, since a backend hands over its messages rather than a feed to query.
  const messageFilter = useMemo(
    () =>
      debouncedText.trim() && debouncedFilter
        ? (message: Message.Message) =>
            matchesFilter(debouncedFilter, message, {
              text: (message) => [
                Message.extractText(message),
                getMessageMetadata(message.id, findSender(members, message), message.sender).authorName,
              ],
            })
        : undefined,
    [debouncedText, debouncedFilter, members],
  );

  // A message picked in a companion is shown even when the filter leaves it out.
  const { jumpTo } = selected;
  const target = jumpTo && messages.find(({ id }) => id === jumpTo);
  const hidden = !!target && !!messageFilter && !messageFilter(target);
  useEffect(() => {
    if (hidden) {
      applyFilterText('');
    }
  }, [hidden, applyFilterText]);

  const menuActions = useMenuBuilder(() => {
    const builder = MenuBuilder.make().root({ label: ['channel-toolbar.title', { ns: ThreadNamespace.key }] });
    if (!showCall) {
      builder.action(
        'filter',
        {
          variant: 'custom',
          label: ['channel-filter.placeholder', { ns: ThreadNamespace.key }],
          render: () => filterElement,
        },
        () => {},
      );
    }
    if (showStartCall) {
      builder.action(
        'start-video-call',
        {
          label: unavailable ?? ['start-video-call.menu', { ns: ThreadNamespace.key }],
          icon: 'ph--video-camera--regular',
          disabled: !!unavailable,
          placement: { zone: 'end' },
          testId: 'thread.channel.call',
        },
        () => {
          void handleStartCall();
        },
      );
    }
    return builder.build();
  }, [showCall, filterElement, showStartCall, unavailable, handleStartCall]);

  const handleSend = (text: string, original?: Message.Message) => {
    if (!channel || !identity || readOnly) {
      return false;
    }

    void invokePromise(ThreadOperation.AppendChannelMessage, {
      channel,
      sender: { identityDid: identity.did },
      text,
      parentMessage: original?.id,
      repliedTo: original?.sender.identityDid,
    });

    return true;
  };

  const handleReply = (messageId: string, text: string) =>
    handleSend(
      text,
      messages.find(({ id }) => id === messageId),
    );

  const handleReact = (messageId: string, emoji: string, active: boolean) => {
    if (channel && identity) {
      void invokePromise(ThreadOperation.SetReaction, {
        channel,
        sender: { identityDid: identity.did },
        message: messageId,
        emoji,
        removed: !active,
      });
    }
  };

  const handleUpdate = (messageId: string, text: string) => {
    const message = messages.find(({ id }) => id === messageId);
    if (channel && message) {
      void invokePromise(ThreadOperation.UpdateMessage, { channel, message, text });
    }
  };

  const handleDelete = (messageId: string) => {
    const message = messages.find(({ id }) => id === messageId);
    if (channel && message) {
      void invokePromise(ThreadOperation.DeleteMessage, { channel, message });
    }
  };

  const handleStop = (messageId: string) => {
    const message = messages.find(({ id }) => id === messageId);
    if (message) {
      PendingReply.stop(message);
    }
  };

  if (!space || !channel || !id) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <ActionToolbar {...menuActions} classNames='dx-document' attendableId={attendableId} />
      </Panel.Header>
      {showCall ? (
        <Panel.Body>
          <Surface.Surface type={AppSurface.Article} data={{ subject: { roomId: id }, attendableId }} limit={1} />
        </Panel.Body>
      ) : (
        <Panel.Body asChild>
          <MessageThread
            {...chatMenu}
            // Remounted per channel, as autofocus applies on mount and a draft belongs to its channel.
            key={id}
            id={id}
            autoFocus={!chatOnly}
            identity={identity ?? undefined}
            members={members}
            messages={messages}
            namedObjects={namedObjects}
            {...selected}
            filter={messageFilter}
            activity={activity}
            onSend={handleSend}
            onMessageUpdate={provider?.updateMessage && !readOnly ? handleUpdate : undefined}
            onMessageReply={provider?.replies ? handleReply : undefined}
            onMessageReact={provider?.reactions && !readOnly ? handleReact : undefined}
            onMessageDelete={provider?.deleteMessage && !readOnly ? handleDelete : undefined}
            onMessageStop={!readOnly ? handleStop : undefined}
            readOnly={readOnly}
          />
        </Panel.Body>
      )}
    </Panel.Root>
  );
};

ChannelArticle.displayName = 'ChannelArticle';
