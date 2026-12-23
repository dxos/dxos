//
// Copyright 2023 DXOS.org
//

import { type Extension } from '@codemirror/state';
import React, {
  type ComponentPropsWithoutRef,
  type ComponentPropsWithRef,
  type PropsWithChildren,
  type ReactNode,
  forwardRef,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Obj, Ref } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { ChatEditor } from '@dxos/react-ui-chat';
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

const buttonGroupClassNames = 'flex flex-row items-center gap-0.5 pe-2';
const buttonClassNames = 'p-1! transition-opacity';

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

export type MessageRootProps = Util.ThemedClassName<
  ComponentPropsWithRef<'div'> & MessageMetadata & Partial<{ continues: boolean; controls: ReactNode }>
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
      controls,
      children,
      classNames,
      ...rootProps
    },
    forwardedRef,
  ) => {
    // Columns mirror Thread.Header (avatar/rail · content · controls) so trailing
    // controls align with the thread header's controls.
    return (
      <div
        data-testid='thread.message'
        {...rootProps}
        className={mx('grid grid-cols-[var(--dx-rail-size)_1fr_min-content] w-full', classNames)}
        ref={forwardedRef}
      >
        <MessageAvatar {...{ authorImgSrc, authorId, authorName, authorAvatarProps }} classNames='pt-1'>
          {continues && <div className='w-px grow bg-separator' />}
        </MessageAvatar>
        <div className='py-1 min-w-0'>{children}</div>
        {controls && <div className='self-start'>{controls}</div>}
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
    <div {...props} className={mx('flex gap-2 items-start', classNames)}>
      <p className='grow flex items-baseline justify-between gap-2 min-w-0 pe-2'>
        <MessageAuthorName authorName={authorName} />
        {timestamp && <MessageTime timestamp={timestamp} />}
      </p>
      {children}
    </div>
  );
};

MessageHeading.displayName = 'Message.Heading';

export type MessageAuthorNameProps = Pick<MessageMetadata, 'authorName'>;

const MessageAuthorName = ({ authorName }: MessageAuthorNameProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <span className='block truncate min-w-0 shrink text-sm text-fg-subtle'>{authorName ?? t('anonymous.label')}</span>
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
  /** When true, the text block is editable. */
  editing?: boolean;
  /** Persist an edited text block. */
  onSave?: (text: string) => void;
  /** Enter was pressed while editing; the host ends the edit, which saves it. */
  onSubmit?: () => void;
};

/**
 * Renders a message's content blocks: text (via editor), proposal, and
 * object/reference tiles (delegated to the injected `Object` component).
 */
const MessageBody = ({ message, editing, onSave, onSubmit }: MessageBodyProps) => {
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
      {textBlock && <TextBlock text={textBlock.text} editing={editing} onSave={onSave} onSubmit={onSubmit} />}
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

type TextBlockProps = {
  text: string;
  editing?: boolean;
  onSave?: (text: string) => void;
  onSubmit?: () => void;
};

/** A message's text: the feed's markdown block, or the chat editor while its author edits it. */
const TextBlock = ({ text, editing, onSave, onSubmit }: TextBlockProps) => {
  const { mentions, strictMentions, resolveLink } = useThreadContext('Message.Text');
  const draftRef = useRef<string | undefined>(undefined);
  const extensions = useMemo(
    () => [command({ mentions, strictMentions }), resolveLink ? objectLinks({ resolve: resolveLink }) : []],
    [mentions, strictMentions, resolveLink],
  );

  const handleChange = useCallback((next: string) => {
    draftRef.current = next;
  }, []);

  const handleSave = useCallback(() => {
    if (draftRef.current !== undefined) {
      onSave?.(draftRef.current);
      draftRef.current = undefined;
    }
  }, [onSave]);

  Hooks.useOnTransition(editing, true, false, handleSave);

  return editing ? (
    <TextEditor text={text} extensions={extensions} onChange={handleChange} onSubmit={onSubmit} />
  ) : (
    <MarkdownBlock classNames='me-4' text={text} markdown={markdownOptions} extensions={extensions} />
  );
};

type TextEditorProps = {
  text: string;
  extensions: Extension;
  onChange: (text: string) => void;
  onSubmit?: () => void;
};

/** Holds the text and extensions it opened with, as a change to either would rebuild the view being typed in. */
const TextEditor = ({ onChange, onSubmit, ...props }: TextEditorProps) => {
  const [{ text, extensions }] = useState(props);
  return (
    <ChatEditor
      classNames='me-4'
      autoFocus
      lineWrapping
      markdown={markdownOptions}
      extensions={extensions}
      value={text}
      onChange={onChange}
      onSubmit={() => onSubmit?.()}
    />
  );
};

//
// Tile
//

export type MessageTileProps = {
  message: MessageType.Message;
  classNames?: MessageRootProps['classNames'];
  /** Whether the avatar-rail continuation line is drawn below the tile; false for the last tile. */
  continues?: boolean;
};

/**
 * Full message tile (frame + heading + controls + body). Reads `Thread.Root`
 * context for metadata resolution, injected renderers, and callbacks. This is
 * the unit rendered by `Thread.Messages`.
 */
const MessageTile = ({ message, classNames, continues = true }: MessageTileProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const {
    getMetadata,
    identityDid,
    editable,
    onMessageDelete,
    onAcceptProposal,
    onAcceptChange,
    onRejectChange,
    onMessageSelect,
    currentMessageId,
  } = useThreadContext('Message.Tile');
  const [editing, setEditing] = useState(false);

  const [blocks] = useObject(message, 'blocks');
  const metadata = getMetadata(message);
  const isAuthor = !!identityDid && identityDid === metadata.authorId;
  const hasProposal = blocks.some((block) => block._tag === 'proposal');
  const hasChange = blocks.some((block) => block._tag === 'change');

  const handleEdit = useCallback(() => setEditing((value) => !value), []);
  const handleDelete = useCallback(() => onMessageDelete?.(message.id), [onMessageDelete, message.id]);
  const handleAcceptProposal = useCallback(() => onAcceptProposal?.(message.id), [onAcceptProposal, message.id]);
  const handleAcceptChange = useCallback(() => onAcceptChange?.(message.id), [onAcceptChange, message.id]);
  const handleRejectChange = useCallback(() => onRejectChange?.(message.id), [onRejectChange, message.id]);
  const handleSelect = useCallback(() => onMessageSelect?.(message.id), [onMessageSelect, message.id]);
  const handleSave = useCallback(
    (text: string) => {
      Obj.update(message, (message) => {
        const block = message.blocks.find((block) => block._tag === 'text');
        if (block && block._tag === 'text') {
          block.text = text;
        }
      });
    },
    [message],
  );

  const showEdit = isAuthor && editable;
  const showAccept = hasProposal && !!onAcceptProposal;
  const showAcceptChange = hasChange && !!onAcceptChange;
  const showRejectChange = hasChange && !!onRejectChange;
  const showDelete = !!onMessageDelete;
  const controls =
    showEdit || showAccept || showAcceptChange || showRejectChange || showDelete ? (
      <div className={buttonGroupClassNames}>
        {showEdit && (
          <Button.Root
            data-testid={editing ? 'thread.message.save' : 'thread.message.edit'}
            variant='ghost'
            icon={editing ? 'ph--check--regular' : 'ph--pencil-simple--regular'}
            iconOnly
            label={t(editing ? 'save-message.label' : 'edit-message.label')}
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
      controls={controls}
      // Selecting a tile is how the host reveals what it refers to (a suggestion's range in the
      // document), so the whole tile is the target — the accent marks which one is showing.
      onClick={onMessageSelect ? handleSelect : undefined}
      aria-current={currentMessageId === message.id ? 'location' : undefined}
      classNames={[
        hoverableControls,
        hoverableFocusedWithinControls,
        onMessageSelect && 'cursor-pointer',
        currentMessageId === message.id && 'bg-current-surface',
        classNames,
      ]}
    >
      <MessageHeading authorName={metadata.authorName} timestamp={metadata.timestamp} />
      <MessageBody message={message} editing={editing} onSave={handleSave} onSubmit={handleEdit} />
    </MessageRoot>
  );
};

MessageTile.displayName = 'Message.Tile';

//
// Group
//

export type MessageGroupProps = {
  /** Consecutive same-sender messages, in ascending time order, rendered as one tile. */
  messages: readonly MessageType.Message[];
  /** Whether the avatar-rail continuation line is drawn below the tile; false for the last tile. */
  continues?: boolean;
  classNames?: MessageRootProps['classNames'];
};

/**
 * Groups consecutive same-sender messages (see `Thread.Messages`'s grouping
 * window) into a single tile: one heading (author + first message's
 * timestamp) followed by one body per message, stacked in order. Per-message
 * edit/delete controls are not shown per-row in a group — v1 shows them for
 * the group's first message only, since the heading/controls layout is keyed
 * to a single message.
 */
const MessageGroup = ({ messages, continues = true, classNames }: MessageGroupProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { getMetadata, identityDid, editable, onMessageDelete, onAcceptProposal } = useThreadContext('Message.Group');
  const [editing, setEditing] = useState(false);

  const first = messages[0];
  const [blocks] = useObject(first, 'blocks');
  const metadata = getMetadata(first);
  const isAuthor = !!identityDid && identityDid === metadata.authorId;
  const hasProposal = blocks.some((block) => block._tag === 'proposal');

  const handleEdit = useCallback(() => setEditing((value) => !value), []);
  const handleDelete = useCallback(() => onMessageDelete?.(first.id), [onMessageDelete, first.id]);
  const handleAcceptProposal = useCallback(() => onAcceptProposal?.(first.id), [onAcceptProposal, first.id]);
  const handleSave = useCallback(
    (text: string) => {
      Obj.update(first, (first) => {
        const block = first.blocks.find((block) => block._tag === 'text');
        if (block && block._tag === 'text') {
          block.text = text;
        }
      });
    },
    [first],
  );

  const showEdit = isAuthor && editable;
  const showAccept = hasProposal && !!onAcceptProposal;
  const showDelete = !!onMessageDelete;
  const controls =
    showEdit || showAccept || showDelete ? (
      <div className={buttonGroupClassNames}>
        {showEdit && (
          <Button.Root
            data-testid={editing ? 'thread.message.save' : 'thread.message.edit'}
            variant='ghost'
            icon={editing ? 'ph--check--regular' : 'ph--pencil-simple--regular'}
            iconOnly
            label={t(editing ? 'save-message.label' : 'edit-message.label')}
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
      controls={controls}
      classNames={[hoverableControls, hoverableFocusedWithinControls, classNames]}
    >
      <MessageHeading authorName={metadata.authorName} timestamp={metadata.timestamp} />
      {messages.map((message) => (
        <MessageBody
          key={message.id}
          message={message}
          editing={editing && message === first}
          onSave={handleSave}
          onSubmit={handleEdit}
        />
      ))}
    </MessageRoot>
  );
};

MessageGroup.displayName = 'Message.Group';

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
  Group: MessageGroup,
};
