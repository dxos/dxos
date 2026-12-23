//
// Copyright 2023 DXOS.org
//

import { Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import React, {
  type ComponentPropsWithoutRef,
  type ComponentPropsWithRef,
  type ReactNode,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import { Obj, Ref } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import {
  EditorMenuProvider,
  type UseEditorMenuProps,
  type UseTextEditorProps,
  useEditorMenu,
  useTextEditor,
} from '@dxos/react-ui-editor';
import { EmojiPickerToolbarButton } from '@dxos/react-ui-pickers';
import * as Avatar from '@dxos/react-ui/Avatar';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Typography from '@dxos/react-ui/Typography';
import type * as Util from '@dxos/react-ui/Util';
import { type ContentBlock, type Message as MessageType } from '@dxos/types';
import { createBasicExtensions, createThemeExtensions, keymap, listener } from '@dxos/ui-editor';
import { hoverableControlItem, hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';
import { hexToEmoji, hexToHue, isTruthy } from '@dxos/util';

import { translationKey } from '#translations';

import { command } from '../command.ts';
import { useThreadContext } from '../context.ts';
import { links } from '../links.ts';
import { type MessageMetadata } from '../types.ts';

const avatarSize = 'md';

const buttonGroupClassNames = 'flex flex-row items-center gap-0.5 pe-2';
const buttonClassNames = 'p-1! transition-opacity';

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
        <div className='flex flex-col items-center gap-2 pt-1'>
          <Avatar.Root
            size={avatarSize}
            hue={authorAvatarProps?.hue || hexToHue(authorId ?? '0')}
            fallback={authorAvatarProps?.emoji || hexToEmoji(authorId ?? '0')}
            src={authorImgSrc}
            label={authorName}
          />
          {continues && <div className='w-px grow bg-separator' />}
        </div>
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
  /** When true, the local user authored this message. */
  isAuthor?: boolean;
  /** When true, the text block is editable. */
  editing?: boolean;
  /** Persist an edited text block. */
  onSave?: (text: string) => void;
};

/**
 * Renders a message's content blocks: text (via editor), proposal, and
 * object/reference tiles (delegated to the injected `Object` component).
 */
const MessageBody = ({ message, isAuthor, editing, onSave }: MessageBodyProps) => {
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
      {textBlock && <TextBlock text={textBlock.text} isAuthor={isAuthor} editing={editing} onSave={onSave} />}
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

const TextBlock = ({
  text,
  isAuthor,
  editing,
  onSave,
}: {
  text: string;
  isAuthor?: boolean;
  editing?: boolean;
  onSave?: (text: string) => void;
}) => {
  const themeMode = Hooks.useThemeMode();
  const { mentions, strictMentions, resolveLink } = useThreadContext('Message.Text');
  const inMemoryContentRef = useRef(text);

  const handleDocumentChange = useCallback((next: string) => {
    inMemoryContentRef.current = next;
  }, []);

  const saveDocumentChange = useCallback(() => {
    onSave?.(inMemoryContentRef.current);
  }, [onSave]);

  Hooks.useOnTransition(editing, true, false, saveDocumentChange);

  const { parentRef, focusAttributes, view } = useTextEditor(
    () => ({
      initialValue: text,
      extensions: [
        // Edit mode is authorisation enough — the control that gets here is already gated on
        // `isAuthor` — and a mid-edit flip to read-only makes the editor drop input silently.
        createBasicExtensions({ readOnly: !editing }),
        createThemeExtensions({ themeMode }),
        command({ mentions, strictMentions }),
        resolveLink ? links({ resolve: resolveLink }) : [],
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            handleDocumentChange(update.state.doc.toString());
          }
        }),
      ],
    }),
    // While editing, the editor owns its content and its authorisation: pinning both keeps an incoming
    // `text` update or member-list refresh from rebuilding the view being typed in. `editing` is
    // itself a dep, so the flip still rebuilds.
    [
      editing,
      editing ? undefined : text,
      editing ? undefined : isAuthor,
      themeMode,
      handleDocumentChange,
      editing ? undefined : mentions,
      editing ? undefined : resolveLink,
    ],
  );

  useEffect(() => {
    if (editing) {
      view?.focus();
    }
  }, [editing, view]);

  return <div ref={parentRef} className='me-4' {...focusAttributes} />;
};

//
// Textbox
//

export type MessageTextboxProps = {
  /** `message` is a row like the messages above it, with the author's avatar; `field` is a well of its own, for a chat. */
  variant?: 'message' | 'field';
  disabled?: boolean;
  /** A popover menu opened by trigger characters; the `field` variant only. */
  menu?: UseEditorMenuProps;
  onSend?: () => void;
  onClear?: () => void;
  onEditorFocus?: () => void;
} & MessageMetadata &
  UseTextEditorProps;

const keyBindings = ({ onSend, onClear }: Pick<MessageTextboxProps, 'onSend' | 'onClear'>) => [
  {
    key: 'Enter',
    run: () => {
      if (onSend) {
        onSend();
        return true;
      }
      return false;
    },
  },
  {
    key: 'Meta+Backspace',
    run: () => {
      if (onClear) {
        onClear();
        return true;
      }
      return false;
    },
  },
];

export type MessageTextboxHandle = {
  focus: () => void;
  /** Empties the textbox in place, so it keeps focus. */
  clear: () => void;
};

const MessageTextbox = forwardRef<MessageTextboxHandle, MessageTextboxProps>(
  (
    {
      id,
      authorId,
      authorName,
      authorImgSrc,
      authorAvatarProps,
      variant = 'message',
      menu,
      disabled,
      extensions,
      onSend,
      onClear,
      onEditorFocus,
      ...editorProps
    },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(translationKey);
    const { groupsRef, extension: menuExtension, ...menuProps } = useEditorMenu(menu ?? {});
    const activeMenuExtension = menu && menuExtension;
    const { parentRef, focusAttributes, view } = useTextEditor(
      () => ({
        id,
        extensions: [
          activeMenuExtension,
          keymap.of(keyBindings({ onSend, onClear })),
          listener({
            onFocus: ({ focusing }) => {
              if (focusing) {
                onEditorFocus?.();
              }
            },
          }),
          extensions,
        ].filter(isTruthy),
        ...editorProps,
      }),
      [id, extensions, activeMenuExtension],
    );

    useImperativeHandle(
      forwardedRef,
      () => ({
        focus: () => view?.focus(),
        clear: () =>
          view?.dispatch({
            changes: { from: 0, to: view.state.doc.length },
            // Undo must not bring back a message that was sent.
            annotations: Transaction.addToHistory.of(false),
          }),
      }),
      [view],
    );

    const handleEmoji = useCallback(
      (emoji: string) => view?.dispatch(view.state.replaceSelection(emoji), { scrollIntoView: true }),
      [view],
    );

    const getView = useCallback(() => view, [view]);

    if (variant === 'field') {
      return (
        <EditorMenuProvider getView={getView} groups={groupsRef.current} {...menuProps}>
          <Input.Frame
            rows={1}
            disabled={disabled}
            // The composer has focus most of the time, so its ring is the neutral one.
            classNames='self-stretch w-auto shrink-0 mx-2 mt-4 mb-2 py-2 ps-3 pe-1 [--dx-focus-ring-color:var(--dx-focused-color)]'
            data-testid='thread.reply'
            end={
              <EmojiPickerToolbarButton
                // Fixed, so that picking the same emoji twice inserts it twice.
                emoji=''
                label={t('insert-emoji.label')}
                triggerVariant='ghost'
                placement='top-end'
                disabled={disabled}
                finalFocusEl={() => view?.contentDOM ?? null}
                onChangeEmoji={handleEmoji}
              />
            }
          >
            <div ref={parentRef} {...focusAttributes} />
          </Input.Frame>
        </EditorMenuProvider>
      );
    }

    return (
      <MessageRoot {...{ id, authorId, authorName, authorImgSrc, authorAvatarProps }} continues={false}>
        {/*
          Addressable: the reply composer is the only textbox in a thread that is not a message body,
          so without a testid a test can only guess at it by editor order.
        */}
        <div
          ref={parentRef}
          data-testid='thread.reply'
          className={mx('py-0.5 me-1 rounded-xs dx-focus-ring', disabled && 'opacity-50')}
          {...focusAttributes}
        />
      </MessageRoot>
    );
  },
);

MessageTextbox.displayName = 'Message.Textbox';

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
      <MessageBody message={message} isAuthor={isAuthor} editing={editing} onSave={handleSave} />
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
          isAuthor={isAuthor}
          editing={editing && message === first}
          onSave={handleSave}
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
  Textbox: MessageTextbox,
  Tile: MessageTile,
  Group: MessageGroup,
};
