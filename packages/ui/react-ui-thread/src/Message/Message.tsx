//
// Copyright 2023 DXOS.org
//

import React, {
  type ComponentPropsWithoutRef,
  type ComponentPropsWithRef,
  type PropsWithChildren,
  type ReactNode,
  forwardRef,
  useCallback,
  useMemo,
} from 'react';

import { Obj, Ref } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { MarkdownBlock } from '@dxos/react-ui-feed';
import * as Avatar from '@dxos/react-ui/Avatar';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Typography from '@dxos/react-ui/Typography';
import type * as Util from '@dxos/react-ui/Util';
import { type ContentBlock, type Message as MessageType } from '@dxos/types';
import { objectLinks } from '@dxos/ui-editor';
import { hoverableControlItem, hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';
import { hexToEmoji, hexToHue } from '@dxos/util';

import { translationKey } from '#translations';

import { command } from '../command.ts';
import { useThreadContext } from '../context.ts';
import { markdownOptions } from '../markdown.ts';
import { type MessageMetadata } from '../types.ts';

const avatarSize = 'md';

const buttonGroupClassNames = 'flex flex-row items-center';
const buttonClassNames = 'p-1! m-0! transition-opacity';

//
// Avatar
//

type MessageAvatarProps = Util.ThemedClassName<PropsWithChildren<MessageMetadata>>;

/** The author's avatar, centred in the rail that every message and the composer below them share. */
export const MessageAvatar = ({
  authorImgSrc,
  authorId,
  authorName,
  authorAvatarProps,
  children,
  classNames,
}: MessageAvatarProps) => (
  <div className={mx('flex flex-col shrink-0 items-center gap-2 w-(--dx-rail-size)', classNames)}>
    <Avatar.Root
      size={avatarSize}
      hue={authorAvatarProps?.hue || hexToHue(authorId ?? '0')}
      fallback={authorAvatarProps?.emoji || hexToEmoji(authorId ?? '0')}
      src={authorImgSrc}
      label={authorName}
    />
    {children}
  </div>
);

//
// Root
//

export type MessageGrouping = {
  /** Another message of the same author's run is above this one, which then shows neither avatar nor heading. */
  grouped?: boolean;
  /** Another message of the same author's run is below this one. */
  groupContinues?: boolean;
};

export type MessageRootProps = Util.ThemedClassName<
  ComponentPropsWithRef<'div'> &
    MessageMetadata &
    Partial<{ continues: boolean; controls: ReactNode } & MessageGrouping>
>;

// TODO(burdon): Show authorName on tooltip.
const MessageRoot = forwardRef<HTMLDivElement, MessageRootProps>(
  (
    {
      authorImgSrc,
      authorId,
      authorName,
      authorAvatarProps,
      continues = true,
      grouped = false,
      groupContinues = false,
      controls,
      children,
      classNames,
      ...rootProps
    },
    forwardedRef,
  ) => {
    const line = continues && <div className={mx('w-px bg-separator', !grouped && 'grow')} />;

    // Columns mirror Thread.Header (avatar/rail · content · controls), so that the two share a content edge.
    return (
      <div
        data-testid='thread.message'
        {...rootProps}
        className={mx('grid grid-cols-[var(--dx-rail-size)_1fr_min-content] w-full', classNames)}
        ref={forwardedRef}
      >
        {grouped ? (
          <div className='flex justify-center w-(--dx-rail-size)'>{line}</div>
        ) : (
          <MessageAvatar {...{ authorImgSrc, authorId, authorName, authorAvatarProps }} classNames='pt-1'>
            {line}
          </MessageAvatar>
        )}
        <div className={mx('min-w-0', !grouped && 'pt-1', !groupContinues && 'pb-1')}>{children}</div>
        {/* As tall as a line of text, so that a message under a heading's keeps its one-line height. */}
        {controls && <div className='self-start flex items-center h-6 pe-2'>{controls}</div>}
      </div>
    );
  },
);

MessageRoot.displayName = 'Message.Root';

//
// Heading
//

export type MessageHeadingProps = Util.ThemedClassName<ComponentPropsWithoutRef<'div'>> &
  Pick<MessageMetadata, 'authorName' | 'timestamp'>;

const MessageHeading = ({ children, classNames, timestamp, authorName, ...props }: MessageHeadingProps) => {
  return (
    <div {...props} className={mx('flex items-center gap-2 min-w-0 pe-2', classNames)}>
      <MessageAuthorName authorName={authorName} />
      {/* Taller than the heading's text, which they must not push apart. */}
      {children && <div className='shrink-0 -my-1'>{children}</div>}
      {timestamp && <MessageTime timestamp={timestamp} />}
    </div>
  );
};

MessageHeading.displayName = 'Message.Heading';

export type MessageAuthorNameProps = Pick<MessageMetadata, 'authorName'>;

const MessageAuthorName = ({ authorName }: MessageAuthorNameProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <span className='block truncate min-w-0 grow text-sm text-fg-subtle'>{authorName ?? t('anonymous.label')}</span>
  );
};

MessageAuthorName.displayName = 'Message.AuthorName';

export type MessageTimeProps = Pick<MessageMetadata, 'timestamp'>;

const MessageTime = ({ timestamp }: MessageTimeProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return timestamp ? (
    <Typography.Timestamp
      date={timestamp}
      variant='relative'
      justNow={t('just-now.label')}
      classNames='shrink-0 text-fg-subtle text-xs'
    />
  ) : null;
};

MessageTime.displayName = 'Message.Time';

//
// Body
//

export type MessageBodyProps = {
  /** The message whose content blocks are rendered. */
  message: MessageType.Message;
};

/**
 * Renders a message's content blocks: text, proposal, and
 * object/reference tiles (delegated to the injected `Object` component).
 */
const MessageBody = ({ message }: MessageBodyProps) => {
  const { components } = useThreadContext('Message.Body');
  const [{ blocks }] = useObject(message);
  const textBlockIndex = blocks.findIndex((block) => block._tag === 'text');
  const textBlock = textBlockIndex !== -1 ? (blocks[textBlockIndex] as ContentBlock.Text) : undefined;
  const proposalBlock = blocks.find((block) => block._tag === 'proposal') as ContentBlock.Proposal | undefined;
  const changeBlock = blocks.find((block) => block._tag === 'change') as ContentBlock.Change | undefined;
  const references = blocks
    .filter((block) => block._tag === 'reference')
    .map((block) => (block as ContentBlock.Reference).reference);
  const Object = components.Object;

  return (
    <>
      {textBlock && <TextBlock text={textBlock.text} />}
      {proposalBlock && <div className='me-4 italic'>{proposalBlock.text}</div>}
      {changeBlock && (
        <p className='me-4 text-sm break-words'>
          {changeBlock.before && <span className='line-through opacity-60'>{changeBlock.before}</span>}
          {changeBlock.before && changeBlock.after && ' '}
          {changeBlock.after && <span>{changeBlock.after}</span>}
        </p>
      )}
      {Object &&
        Ref.Array.targets(references).map((reference, index) => (
          <Object key={index} subject={reference as Obj.Unknown} />
        ))}
    </>
  );
};

MessageBody.displayName = 'Message.Body';

/** A message's text, drawn by the feed's markdown block. */
const TextBlock = ({ text }: { text: string }) => {
  const { mentions, strictMentions, resolveLink } = useThreadContext('Message.Text');
  const extensions = useMemo(
    () => [command({ mentions, strictMentions }), resolveLink ? objectLinks({ resolve: resolveLink }) : []],
    [mentions, strictMentions, resolveLink],
  );

  return <MarkdownBlock classNames='me-4' text={text} markdown={markdownOptions} extensions={extensions} />;
};

//
// Tile
//

export type MessageTileProps = {
  message: MessageType.Message;
  classNames?: MessageRootProps['classNames'];
  /** Whether the avatar-rail continuation line is drawn below the tile; false for the last tile. */
  continues?: boolean;
} & MessageGrouping;

/**
 * Full message tile (frame + heading + controls + body). Reads `Thread.Root`
 * context for metadata resolution, injected renderers, and callbacks. This is
 * the unit rendered by `Thread.Messages`.
 */
const MessageTile = ({ message, classNames, continues = true, grouped, groupContinues }: MessageTileProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const {
    getMetadata,
    identityDid,
    onMessageUpdate,
    onMessageDelete,
    onAcceptProposal,
    onAcceptChange,
    onRejectChange,
    onMessageSelect,
    currentMessageId,
    editingMessage,
    onMessageEdit,
  } = useThreadContext('Message.Tile');
  const editing = editingMessage?.id === message.id;

  const [blocks] = useObject(message, 'blocks');
  const metadata = getMetadata(message);
  const isAuthor = !!identityDid && identityDid === metadata.authorId;
  const hasText = blocks.some((block) => block._tag === 'text');
  const hasProposal = blocks.some((block) => block._tag === 'proposal');
  const hasChange = blocks.some((block) => block._tag === 'change');

  const handleEdit = useCallback(
    () => onMessageEdit?.(editing ? undefined : message),
    [onMessageEdit, editing, message],
  );
  const handleDelete = useCallback(() => {
    if (editing) {
      onMessageEdit?.(undefined);
    }
    onMessageDelete?.(message.id);
  }, [onMessageDelete, onMessageEdit, editing, message.id]);
  const handleAcceptProposal = useCallback(() => onAcceptProposal?.(message.id), [onAcceptProposal, message.id]);
  const handleAcceptChange = useCallback(() => onAcceptChange?.(message.id), [onAcceptChange, message.id]);
  const handleRejectChange = useCallback(() => onRejectChange?.(message.id), [onRejectChange, message.id]);
  const handleSelect = useCallback(() => onMessageSelect?.(message.id), [onMessageSelect, message.id]);
  const showEdit = isAuthor && hasText && !!onMessageUpdate && !!onMessageEdit;
  const showAccept = hasProposal && !!onAcceptProposal;
  const showAcceptChange = hasChange && !!onAcceptChange;
  const showRejectChange = hasChange && !!onRejectChange;
  const showDelete = isAuthor && !!onMessageDelete;
  const controls =
    showEdit || showAccept || showAcceptChange || showRejectChange || showDelete ? (
      <div className={buttonGroupClassNames}>
        {showEdit && (
          <Button.Root
            data-testid='thread.message.edit'
            variant='ghost'
            icon='ph--pencil-simple--regular'
            iconOnly
            label={t('edit-message.label')}
            classNames={[buttonClassNames, hoverableControlItem]}
            onClick={handleEdit}
          />
        )}
        {showAccept && (
          <Button.Root
            data-testid='thread.message.accept'
            variant='ghost'
            icon='ph--check--regular'
            iconOnly
            label={t('accept-proposal.label')}
            classNames={[buttonClassNames, hoverableControlItem]}
            onClick={handleAcceptProposal}
          />
        )}
        {showAcceptChange && (
          <Button.Root
            data-testid='thread.message.accept-change'
            variant='ghost'
            icon='ph--check--regular'
            iconOnly
            label={t('accept-change.label')}
            classNames={[buttonClassNames, hoverableControlItem]}
            onClick={handleAcceptChange}
          />
        )}
        {showRejectChange && (
          <Button.Root
            data-testid='thread.message.reject-change'
            variant='ghost'
            icon='ph--x--regular'
            iconOnly
            label={t('reject-change.label')}
            classNames={[buttonClassNames, hoverableControlItem]}
            onClick={handleRejectChange}
          />
        )}
        {showDelete && (
          <Button.Root
            data-testid='thread.message.delete'
            variant='ghost'
            icon='ph--x--regular'
            iconOnly
            label={t('delete-message.label')}
            classNames={[buttonClassNames, hoverableControlItem]}
            onClick={handleDelete}
          />
        )}
      </div>
    ) : undefined;

  return (
    <MessageRoot
      {...metadata}
      continues={continues}
      grouped={grouped}
      groupContinues={groupContinues}
      controls={grouped && controls}
      // Selecting a tile is how the host reveals what it refers to (a suggestion's range in the
      // document), so the whole tile is the target — the accent marks which one is showing.
      onClick={onMessageSelect ? handleSelect : undefined}
      aria-current={currentMessageId === message.id ? 'location' : undefined}
      classNames={[
        hoverableControls,
        hoverableFocusedWithinControls,
        onMessageSelect && 'cursor-pointer',
        (editing || currentMessageId === message.id) && 'bg-current-surface',
        classNames,
      ]}
    >
      {!grouped && (
        <MessageHeading authorName={metadata.authorName} timestamp={metadata.timestamp}>
          {controls}
        </MessageHeading>
      )}
      <MessageBody message={message} />
    </MessageRoot>
  );
};

MessageTile.displayName = 'Message.Tile';

//
// Message
//

export const Message = {
  Root: MessageRoot,
  Heading: MessageHeading,
  AuthorName: MessageAuthorName,
  Time: MessageTime,
  Body: MessageBody,
  Tile: MessageTile,
};
