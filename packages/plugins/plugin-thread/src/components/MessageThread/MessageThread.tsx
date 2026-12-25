//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type Identity, type Space } from '@dxos/halo';
import {
  type ObjectTileComponent,
  Thread,
  type ThreadMessagesProps,
  type ThreadRootProps,
  type ThreadTextboxProps,
} from '@dxos/react-ui-thread';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Util from '@dxos/react-ui/Util';
import { type Message } from '@dxos/types';
import { hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';

import { ThreadNamespace } from '../../namespace.ts';
import { findSender, getMessageMetadata } from '../../util.ts';

export type MessageThreadProps = Util.ThemedClassName<
  {
    /** Stable id used for the underlying thread root and message metadata. */
    id: string;
    /** Identity used to attribute outgoing messages in the textbox metadata. */
    identity?: Identity.Info;
    /** Space members for rendering sender names/avatars on incoming messages. */
    members: readonly Space.Member[];
    /** Messages to render in order. */
    messages: readonly Message.Message[];
    /** Id of a message to scroll to. */
    jumpTo?: string;
    /** Called when that message has been scrolled to. */
    onJumped?: () => void;
    /** Hides the messages it does not match; undefined shows them all. */
    filter?: ThreadMessagesProps['filter'];
    /** Activity indicator (e.g. processing) shown beneath the textbox. */
    activity?: boolean;
    /** Autofocus textbox */
    autoFocus?: boolean;
    /** Marks the thread as the current/attended one. */
    current?: boolean | string;
    /**
     * When true, hide the composer textbox and activity indicator. Used for
     * channels whose source-of-truth lives elsewhere (e.g. externally-synced
     * Slack/Discord channels keyed by a foreign id) — sending isn't meaningful
     * because there is no local-write path back to the source.
     */
    readOnly?: boolean;
    /**
     * Called with the user's textbox content when they press send.
     * Returning `true` signals the message was accepted; the textbox is then cleared.
     */
    onSend: (text: string) => boolean;
  } & Pick<
    ThreadRootProps,
    | 'mentions'
    | 'resolveLink'
    | 'namedObjects'
    | 'onMessageUpdate'
    | 'onMessageReply'
    | 'onMessageReact'
    | 'onMessageDelete'
    | 'onMessageStop'
  > &
    Pick<ThreadTextboxProps, 'menu'>
>;

/**
 * Pure message-thread UI: message list + composer textbox + activity
 * indicator, built on the `@dxos/react-ui-thread` primitives. Does not load
 * data or invoke operations — the caller passes messages and an `onSend`
 * callback. Used by `ChannelArticle` and `ThreadArticle`.
 */
export const MessageThread = Util.composable<HTMLDivElement, MessageThreadProps>(
  (
    {
      id,
      identity,
      members,
      messages,
      jumpTo,
      onJumped,
      filter,
      activity,
      onSend,
      autoFocus,
      current,
      readOnly,
      mentions,
      resolveLink,
      namedObjects,
      onMessageUpdate,
      onMessageReply,
      onMessageReact,
      onMessageDelete,
      onMessageStop,
      menu,
      ...props
    },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(ThreadNamespace.key);

    const components = useMemo(() => ({ Object: ObjectTile }), []);

    const textboxMetadata = useMemo(() => getMessageMetadata(id, identity), [id, identity]);

    const getMetadata = useCallback(
      (message: Message.Message) => {
        // Pass `message.sender` as the fallback so externally-synced messages
        // (Slack, etc.) display the source-side sender name instead of "Anonymous"
        // when no DXOS identity matches.
        return getMessageMetadata(message.id, findSender(members, message), message.sender, message.created);
      },
      [members],
    );

    return (
      <Thread.Root
        getMetadata={getMetadata}
        components={components}
        identityDid={identity?.did}
        mentions={mentions}
        strictMentions
        resolveLink={resolveLink}
        namedObjects={namedObjects}
        onMessageUpdate={onMessageUpdate}
        onMessageReply={onMessageReply}
        onMessageReact={onMessageReact}
        onMessageDelete={onMessageDelete}
        onMessageStop={onMessageStop}
      >
        <Thread.Content
          {...Util.composableProps(props, { classNames: 'dx-expand' })}
          id={id}
          current={current}
          ref={forwardedRef}
        >
          <Thread.Messages
            id={id}
            messages={messages}
            jumpTo={jumpTo}
            onJumped={onJumped}
            filter={filter}
            empty={t('channel-filter-empty.message')}
          />
          {!readOnly && (
            <Layout.Flex column classNames='dx-document shrink-0'>
              <Thread.Textbox
                {...textboxMetadata}
                variant='field'
                menu={menu}
                autoFocus={autoFocus}
                placeholder={t('message.placeholder')}
                onSend={onSend}
              />
              <Thread.Status activity={activity}>{t('activity.message')}</Thread.Status>
            </Layout.Flex>
          )}
        </Thread.Content>
      </Thread.Root>
    );
  },
);

/**
 * Object/reference message-block tile, injected into `Thread.Root` so that
 * `@dxos/react-ui-thread` stays free of `@dxos/app-framework`. Renders the
 * referenced subject via an app-framework `Surface` (the card role).
 */
const ObjectTile: ObjectTileComponent = ({ subject }) => {
  const Fallback = useCallback(() => <span className='p-1 text-sm text-fg-muted'>{subject.id}</span>, [subject]);
  return (
    <Card.Root classNames={mx('grid col-span-3 py-1 pr-4', hoverableControls, hoverableFocusedWithinControls)}>
      <Surface.Surface
        type={AppSurface.CardContent}
        limit={1}
        data={{ subject } satisfies AppSurface.ObjectCardData}
        fallback={Fallback}
      />
    </Card.Root>
  );
};
