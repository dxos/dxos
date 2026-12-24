//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type Identity, type Space } from '@dxos/halo';
import { type ObjectTileComponent, Thread, type ThreadRootProps, type ThreadTextboxProps } from '@dxos/react-ui-thread';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';
import { type Message } from '@dxos/types';
import { hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';

import { ThreadNamespace } from '../../namespace.ts';
import { getMessageMetadata } from '../../util.ts';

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
    /** Id of a message to scroll to when it changes. */
    jumpTo?: string;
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
      activity,
      onSend,
      autoFocus,
      current,
      readOnly,
      mentions,
      resolveLink,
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
        // TODO(burdon): Factor out.
        const sender = members.find(
          (member) =>
            (message.sender.identityDid && member.did === message.sender.identityDid) ||
            (message.sender.identityKey && member.identityKey === message.sender.identityKey),
        );

        // Pass `message.sender` as the fallback so externally-synced messages
        // (Slack, etc.) display the source-side sender name instead of "Anonymous"
        // when no DXOS identity matches.
        return getMessageMetadata(message.id, sender, message.sender, message.created);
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
          <Thread.Messages id={id} messages={messages} jumpTo={jumpTo} />
          {!readOnly && (
            <>
              <Thread.Textbox
                {...textboxMetadata}
                variant='field'
                menu={menu}
                autoFocus={autoFocus}
                placeholder={t('message.placeholder')}
                onSend={onSend}
              />
              <Thread.Status activity={activity}>{t('activity.message')}</Thread.Status>
            </>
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
