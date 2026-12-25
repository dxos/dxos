//
// Copyright 2023 DXOS.org
//

import React, {
  type ComponentPropsWithoutRef,
  type ComponentPropsWithRef,
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  forwardRef,
  useCallback,
  useMemo,
} from 'react';

import { Obj, Ref } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { Shimmer } from '@dxos/react-ui-components';
import { MarkdownBlock } from '@dxos/react-ui-feed';
import * as Avatar from '@dxos/react-ui/Avatar';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import * as Typography from '@dxos/react-ui/Typography';
import type * as Util from '@dxos/react-ui/Util';
import { type ContentBlock, type Message as MessageType } from '@dxos/types';
import { objectLinks, objectNames } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';
import { hexToEmoji, hexToHue } from '@dxos/util';

import { translationKey } from '#translations';

import { command } from '../command.ts';
import { useThreadContext } from '../context.ts';
import { markdownOptions } from '../markdown.ts';
import { type Reaction } from '../reactions.ts';
import { getMessageSummary } from '../text.ts';
import { type MessageMetadata } from '../types.ts';

const avatarSize = 'md';

const buttonClassNames = 'p-1! m-0!';

/** The reactions a message's toolbar offers. */
const QUICK_REACTIONS = [
  { emoji: '👍', label: 'react-plus-one.label' },
  { emoji: '🙏', label: 'react-thanks.label' },
  { emoji: '❤️', label: 'react-love.label' },
] as const;

/** Leaves the caret in the composer when a reaction is clicked. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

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
    Partial<
      {
        continues: boolean;
        /** What the message replies to, on a line above the author. */
        quote: ReactNode;
        /** Actions on the message, floating at its top right while it is hovered or the keyboard is on it. */
        controls: ReactNode;
        /** Whether the actions float above the row, or inside it where something above must stay in reach. */
        controlsPosition: 'above' | 'inside';
      } & MessageGrouping
    >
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
      quote,
      controls,
      controlsPosition = 'above',
      children,
      classNames,
      ...rootProps
    },
    forwardedRef,
  ) => {
    const line = continues && <div className={mx('w-px bg-separator', !grouped && 'grow')} />;

    // The rail is as wide as Thread.Header's, so that the two share a content edge.
    return (
      <div
        data-testid='thread.message'
        {...rootProps}
        className={mx('group/message relative grid grid-cols-[var(--dx-rail-size)_1fr] w-full', classNames)}
        ref={forwardedRef}
      >
        {controls && <MessageToolbar position={controlsPosition}>{controls}</MessageToolbar>}
        {quote && <div className='col-start-2 min-w-0 pe-2 pt-1'>{quote}</div>}
        {grouped ? (
          <div className='flex justify-center w-(--dx-rail-size)'>{line}</div>
        ) : (
          <MessageAvatar {...{ authorImgSrc, authorId, authorName, authorAvatarProps }} classNames='pt-1'>
            {line}
          </MessageAvatar>
        )}
        <div className={mx('min-w-0', !grouped && 'pt-1', !groupContinues && 'pb-1')}>{children}</div>
      </div>
    );
  },
);

MessageRoot.displayName = 'Message.Root';

//
// Toolbar
//

type MessageToolbarProps = PropsWithChildren<{ position: NonNullable<MessageRootProps['controlsPosition']> }>;

/**
 * The message's actions, above its top right corner. A pointer has to rest on the message for 200ms, so that crossing
 * the thread does not flash one toolbar after another. While hidden it lets the pointer through, since it lies over the
 * message above; `[:hover]` rather than `hover:`, so that a tap reveals it on a touch screen. Sticky, so that it stays
 * in view on a message whose top is scrolled out.
 */
const MessageToolbar = ({ position, children }: MessageToolbarProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <div
      className={mx('absolute z-10 right-2 bottom-0 pointer-events-none', position === 'above' ? '-top-6.5' : 'top-0')}
    >
      <div
        role='group'
        aria-label={t('message-toolbar.label')}
        data-testid='thread.message.toolbar'
        className={mx(
          'sticky top-1 flex items-center rounded-sm border border-separator bg-modal-surface shadow-sm',
          'opacity-0 group-[:hover]/message:opacity-100 group-[:hover]/message:pointer-events-auto',
          // `pointer-events` waits too, or a click could land on a button that is not shown yet.
          'transition-[opacity,pointer-events] transition-discrete duration-0 group-[:hover]/message:delay-200',
          // Not any focus, since a clicked button would hold the toolbar open after the pointer has left.
          'group-has-focus-visible/message:opacity-100 group-has-focus-visible/message:pointer-events-auto',
        )}
      >
        {children}
      </div>
    </div>
  );
};

MessageToolbar.displayName = 'Message.Toolbar';

//
// Quote
//

export type MessageQuoteProps = {
  /** The message replied to; undefined when it can no longer be found. */
  message?: MessageType.Message;
  /** Goes to the message (omit where it cannot be reached). */
  onSelect?: () => void;
};

/** One line naming the message that another one replies to. */
const MessageQuote = ({ message, onSelect }: MessageQuoteProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  if (!message) {
    return <p className='truncate text-xs italic text-fg-subtle'>{t('original-unavailable.message')}</p>;
  }
  return <MessageQuoteText message={message} onSelect={onSelect} />;
};

MessageQuote.displayName = 'Message.Quote';

const MessageQuoteText = ({ message, onSelect }: MessageQuoteProps & { message: MessageType.Message }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { getMetadata } = useThreadContext('Message.Quote');
  useObject(message, 'blocks');
  return (
    <button
      type='button'
      data-testid='thread.message.quote'
      className='flex items-center gap-1 max-w-full text-start text-xs text-fg-muted hover:text-fg'
      disabled={!onSelect}
      onClick={onSelect}
    >
      <Icon.Icon icon='ph--arrow-bend-up-left--regular' classNames='shrink-0 size-3' />
      <span className='shrink-0 font-medium'>{getMetadata(message).authorName ?? t('anonymous.label')}</span>
      <span className='truncate min-w-0'>{getMessageSummary(message)}</span>
    </button>
  );
};

//
// Heading
//

export type MessageHeadingProps = Util.ThemedClassName<ComponentPropsWithoutRef<'div'>> &
  Pick<MessageMetadata, 'authorName' | 'timestamp'>;

const MessageHeading = ({ children, classNames, timestamp, authorName, ...props }: MessageHeadingProps) => {
  return (
    <div {...props} className={mx('flex items-center gap-2 min-w-0 pe-2', classNames)}>
      <MessageAuthorName authorName={authorName} />
      {timestamp && <MessageTime timestamp={timestamp} />}
      {children}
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
      {/* A suggested change leads, so its explanation reads as the reason for it. */}
      {changeBlock && (
        <p className='me-4 text-sm break-words'>
          {changeBlock.before && <span className='line-through opacity-60'>{changeBlock.before}</span>}
          {changeBlock.before && changeBlock.after && ' '}
          {changeBlock.after && <span>{changeBlock.after}</span>}
        </p>
      )}
      {textBlock &&
        (textBlock.pending ? (
          <p className='me-4 flex'>
            <Shimmer>{textBlock.text}</Shimmer>
          </p>
        ) : (
          <TextBlock text={textBlock.text} />
        ))}
      {proposalBlock && <div className='me-4 italic'>{proposalBlock.text}</div>}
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
  const { mentions, strictMentions, resolveLink, namedObjects } = useThreadContext('Message.Text');
  const extensions = useMemo(
    () => [
      command({ mentions, strictMentions }),
      resolveLink ? objectLinks({ resolve: resolveLink }) : [],
      namedObjects ? objectNames(namedObjects) : [],
    ],
    [mentions, strictMentions, resolveLink, namedObjects],
  );

  return <MarkdownBlock classNames='me-4' text={text} markdown={markdownOptions} extensions={extensions} />;
};

//
// Reactions
//

export type MessageReactionsProps = {
  message: MessageType.Message;
  reactions: readonly Reaction[];
};

/** The emojis on a message with how many people put each there; a click adds the reader's own, or takes it off, but not on their own message. */
const MessageReactions = ({ message, reactions }: MessageReactionsProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { getMetadata, identityDid, onMessageReact } = useThreadContext('Message.Reactions');
  const canReact = !!onMessageReact && !(identityDid && getMetadata(message).authorId === identityDid);
  return (
    <div
      role='group'
      aria-label={t('reactions.label')}
      data-testid='thread.message.reactions'
      className='flex flex-wrap gap-1 me-4 py-1'
    >
      {reactions.map(({ emoji, reactions }) => {
        const own = hasReacted(reactions, identityDid);
        const names = reactions.map((reaction) => getMetadata(reaction).authorName ?? t('anonymous.label')).join(', ');
        return (
          <Tooltip.Trigger key={emoji} asChild side='top' content={names}>
            <button
              type='button'
              data-testid='thread.message.reaction'
              aria-label={`${emoji} ${reactions.length}: ${names}`}
              aria-pressed={own}
              // Not `disabled`, which would also keep the names from showing.
              aria-disabled={!canReact}
              className={mx(
                'flex items-center gap-1 px-1.5 rounded-sm border text-xs leading-5 tabular-nums',
                own ? 'border-accent-text text-accent-text' : 'border-separator text-fg-muted',
                canReact ? 'hover:bg-hover-surface' : 'cursor-default',
              )}
              onMouseDown={keepFocus}
              onClick={(event) => {
                event.stopPropagation();
                if (canReact) {
                  onMessageReact(message.id, emoji, !own);
                }
              }}
            >
              <span>{emoji}</span>
              <span>{reactions.length}</span>
            </button>
          </Tooltip.Trigger>
        );
      })}
    </div>
  );
};

MessageReactions.displayName = 'Message.Reactions';

const hasReacted = (reactions: readonly MessageType.Message[] | undefined, identityDid: string | undefined): boolean =>
  !!identityDid && !!reactions?.some(({ sender }) => sender.identityDid === identityDid);

//
// Tile
//

export type MessageTileProps = {
  message: MessageType.Message;
  reactions?: readonly Reaction[];
  classNames?: MessageRootProps['classNames'];
  /** Whether the keyboard is on the message; the thread's `currentMessageId` is current too. */
  current?: boolean;
  /** Whether the avatar-rail continuation line is drawn below the tile; false for the last tile. */
  continues?: boolean;
} & Pick<MessageRootProps, 'quote' | 'controlsPosition'> &
  MessageGrouping;

/**
 * Full message tile (frame + heading + controls + body). Reads `Thread.Root`
 * context for metadata resolution, injected renderers, and callbacks. This is
 * the unit rendered by `Thread.Messages`.
 */
const MessageTile = ({
  message,
  reactions,
  classNames,
  current: currentProp = false,
  continues = true,
  grouped,
  groupContinues,
  quote,
  controlsPosition,
}: MessageTileProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const {
    getMetadata,
    identityDid,
    onMessageUpdate,
    onMessageReply,
    onMessageReact,
    onMessageDelete,
    onMessageStop,
    onAcceptProposal,
    onAcceptChange,
    onRejectChange,
    onMessageSelect,
    currentMessageId,
    target,
    onTargetChange,
  } = useThreadContext('Message.Tile');
  const targeted = target?.message.id === message.id;
  const current = currentProp || currentMessageId === message.id;
  const editing = targeted && target.mode === 'edit';
  const replying = targeted && target.mode === 'reply';

  const [blocks] = useObject(message, 'blocks');
  const metadata = getMetadata(message);
  const isAuthor = !!identityDid && identityDid === metadata.authorId;
  const hasText = blocks.some((block) => block._tag === 'text');
  const hasProposal = blocks.some((block) => block._tag === 'proposal');
  const hasChange = blocks.some((block) => block._tag === 'change');

  const handleReply = useCallback(
    () => onTargetChange?.(replying ? undefined : { mode: 'reply', message }),
    [onTargetChange, replying, message],
  );
  const handleEdit = useCallback(
    () => onTargetChange?.(editing ? undefined : { mode: 'edit', message }),
    [onTargetChange, editing, message],
  );
  const handleDelete = useCallback(() => {
    if (targeted) {
      onTargetChange?.(undefined);
    }
    onMessageDelete?.(message.id);
  }, [onMessageDelete, onTargetChange, targeted, message.id]);
  const handleStop = useCallback(() => onMessageStop?.(message.id), [onMessageStop, message.id]);
  const handleAcceptProposal = useCallback(() => onAcceptProposal?.(message.id), [onAcceptProposal, message.id]);
  const handleAcceptChange = useCallback(() => onAcceptChange?.(message.id), [onAcceptChange, message.id]);
  const handleRejectChange = useCallback(() => onRejectChange?.(message.id), [onRejectChange, message.id]);
  const handleSelect = useCallback(() => onMessageSelect?.(message.id), [onMessageSelect, message.id]);
  const showEdit = isAuthor && hasText && !!onMessageUpdate && !!onTargetChange;
  const showReact = !isAuthor && !!onMessageReact;
  const showReply = !isAuthor && !!onMessageReply && !!onTargetChange;
  const showAccept = hasProposal && !!onAcceptProposal;
  const showAcceptChange = hasChange && !!onAcceptChange;
  const showRejectChange = hasChange && !!onRejectChange;
  const showDelete = isAuthor && !!onMessageDelete;
  const showStop = !!onMessageStop && blocks.some((block) => block._tag === 'text' && block.pending);
  const controls =
    showReact ||
    showReply ||
    showEdit ||
    showAccept ||
    showAcceptChange ||
    showRejectChange ||
    showDelete ||
    showStop ? (
      <>
        {showReact &&
          QUICK_REACTIONS.map(({ emoji, label }) => {
            const own = hasReacted(reactions?.find((reaction) => reaction.emoji === emoji)?.reactions, identityDid);
            return (
              <Tooltip.Trigger key={emoji} asChild side='bottom' content={t(label)}>
                <Button.Root
                  data-testid='thread.message.react'
                  variant='ghost'
                  compact
                  aria-pressed={own}
                  classNames={['m-0! w-7', own && 'bg-current-surface']}
                  onMouseDown={keepFocus}
                  onClick={(event) => {
                    event.stopPropagation();
                    onMessageReact(message.id, emoji, !own);
                  }}
                >
                  <span aria-hidden>{emoji}</span>
                  <span className='sr-only'>{t(label)}</span>
                </Button.Root>
              </Tooltip.Trigger>
            );
          })}
        {showReply && (
          <Button.Root
            data-testid='thread.message.reply'
            variant='ghost'
            icon='ph--arrow-bend-up-left--regular'
            iconOnly
            label={t('reply-message.label')}
            classNames={buttonClassNames}
            onClick={handleReply}
          />
        )}
        {showEdit && (
          <Button.Root
            data-testid='thread.message.edit'
            variant='ghost'
            icon='ph--pencil-simple--regular'
            iconOnly
            label={t('edit-message.label')}
            classNames={buttonClassNames}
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
            classNames={buttonClassNames}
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
            classNames={buttonClassNames}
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
            classNames={buttonClassNames}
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
            classNames={buttonClassNames}
            onClick={handleDelete}
          />
        )}
        {showStop && (
          <Button.Root
            data-testid='thread.message.stop'
            variant='ghost'
            icon='ph--stop--regular'
            iconOnly
            label={t('stop-message.label')}
            classNames={buttonClassNames}
            onClick={handleStop}
          />
        )}
      </>
    ) : undefined;

  return (
    <MessageRoot
      {...metadata}
      continues={continues}
      grouped={grouped}
      groupContinues={groupContinues}
      quote={quote}
      controls={controls}
      controlsPosition={controlsPosition}
      // Selecting a tile is how the host reveals what it refers to (a suggestion's range in the
      // document), so the whole tile is the target — the accent marks which one is showing.
      onClick={onMessageSelect ? handleSelect : undefined}
      aria-current={current ? 'location' : undefined}
      classNames={[
        onMessageSelect && 'cursor-pointer',
        classNames,
        // Last, so that it also holds under the pointer.
        (targeted || current) && 'bg-current-surface hover:bg-current-surface',
      ]}
    >
      {!grouped && <MessageHeading authorName={metadata.authorName} timestamp={metadata.timestamp} />}
      <MessageBody message={message} />
      {reactions && <MessageReactions message={message} reactions={reactions} />}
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
  Quote: MessageQuote,
  Reactions: MessageReactions,
  Tile: MessageTile,
};
