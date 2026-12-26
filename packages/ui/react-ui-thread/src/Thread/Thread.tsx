//
// Copyright 2023 DXOS.org
//

import { Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { format } from 'date-fns/format';
import { type Locale } from 'date-fns/locale';
import { startOfDay } from 'date-fns/startOfDay';
import React, {
  type ComponentPropsWithRef,
  type PropsWithChildren,
  type ReactNode,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';

import { Obj } from '@dxos/echo';
import { ChatComposer, type ChatComposerProps, type ChatEditorController } from '@dxos/react-ui-chat';
import {
  MessageList,
  type MessageListController,
  type MessageRenderer,
  SelectionGroupContext,
  createSelectionGroup,
  useFeedModel,
} from '@dxos/react-ui-feed';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Typography from '@dxos/react-ui/Typography';
import * as Util from '@dxos/react-ui/Util';
import { type Message as MessageType } from '@dxos/types';
import { objectLinks } from '@dxos/ui-editor';
import { hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';
import { type ComposableProps } from '@dxos/ui-types';

import { translationKey } from '#translations';

import { command } from '../command.ts';
import { type ComposerTarget, ThreadContextProvider, useThreadContext } from '../context.ts';
import { markdownOptions } from '../markdown.ts';
import { Message, MessageAvatar, type MessageGrouping } from '../Message/index.ts';
import { type Reaction, reduceReactions, senderKey } from '../reactions.ts';
import { getMessageText } from '../text.ts';
import { type MessageMetadata, type ThreadContextValue } from '../types.ts';

//
// Root
//

export type ThreadRootProps = PropsWithChildren<
  Omit<ThreadContextValue, 'components'> & Partial<Pick<ThreadContextValue, 'components'>>
>;

/**
 * Headless root of a thread. Provides message-tile context (metadata resolver,
 * injected renderers, callbacks). Renders no DOM of its own — wrap the visible
 * thread chrome in `Thread.Content`.
 */
const ThreadRoot = ({
  children,
  getMetadata,
  components,
  identityDid,
  mentions,
  strictMentions,
  resolveLink,
  namedObjects,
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
}: ThreadRootProps) => {
  // Composer focus handler registered by Thread.Textbox; invoked by Thread.Header's caret.
  const [composer, setComposer] = useState<{ focus: () => void }>();
  const registerComposerFocus = useCallback((focus: (() => void) | undefined) => setComposer(focus && { focus }), []);
  const focusComposer = useCallback(() => composer?.focus(), [composer]);

  const [target, setTarget] = useState<ComposerTarget>();

  // Each message is its own editor; the group keeps the thread to one selection.
  const selectionGroup = useMemo(createSelectionGroup, []);

  return (
    <ThreadContextProvider
      getMetadata={getMetadata}
      components={components ?? {}}
      identityDid={identityDid}
      mentions={mentions}
      strictMentions={strictMentions}
      resolveLink={resolveLink}
      namedObjects={namedObjects}
      registerComposerFocus={registerComposerFocus}
      focusComposer={focusComposer}
      target={target}
      onTargetChange={composer && setTarget}
      onMessageUpdate={onMessageUpdate}
      onMessageReply={onMessageReply}
      onMessageReact={onMessageReact}
      onMessageDelete={onMessageDelete}
      onMessageStop={onMessageStop}
      onAcceptProposal={onAcceptProposal}
      onAcceptChange={onAcceptChange}
      onRejectChange={onRejectChange}
      onMessageSelect={onMessageSelect}
      currentMessageId={currentMessageId}
    >
      <SelectionGroupContext.Provider value={selectionGroup}>{children}</SelectionGroupContext.Provider>
    </ThreadContextProvider>
  );
};

ThreadRoot.displayName = 'Thread.Root';

//
// Content
//

type ThreadContentExtra = {
  id?: string;
  current?: boolean | string;
} & Pick<ComponentPropsWithRef<'div'>, 'onClickCapture' | 'onFocusCapture'>;

export type ThreadContentProps = ComposableProps<ThreadContentExtra>;

/** Visible thread container (the attention surface that hosts header / messages / composer). */
const ThreadContent = Util.composable<HTMLDivElement, ThreadContentExtra>(
  ({ children, current, id, ...props }, forwardedRef) => {
    return (
      <div
        {...Util.composableProps(props, {
          role: 'group',
          classNames: [
            'flex flex-col bg-[var(--surface-bg)] current-related dx-attention-surface [--controls-opacity:0]',
            hoverableFocusedWithinControls,
          ],
        })}
        data-testid='thread'
        id={id}
        aria-current={current ? 'location' : undefined}
        ref={forwardedRef}
      >
        {children}
      </div>
    );
  },
);

ThreadContent.displayName = 'Thread.Content';

//
// Header
//

export type ThreadHeaderProps = Omit<
  ComposableProps<{
    /** Snippet text rendered inside a `<p>` (a string, not a DOM element). */
    title?: string;
    /** When the thread was started (ISO); shown relative ("5 minutes ago") in place of a missing `title`. */
    timestamp?: string;
    detached?: boolean;
    /** Whether this is the current/selected thread; accents the caret and the title. */
    current?: boolean;
    /** Trailing controls rendered in the right column. */
    controls?: ReactNode;
    /** Invoked when the caret affordance is activated to select/focus this thread. */
    onSelect?: () => void;
  }>,
  'children'
>;

/**
 * Thread header row: caret (rail) · snippet (content) · controls. Owns its own
 * `[rail · 1fr · controls]` grid, whose rail is as wide as a message's — no grid is leaked in from the caller.
 */
const ThreadHeader = Util.composable<HTMLDivElement, ThreadHeaderProps>(
  ({ title, timestamp, detached, current, controls, onSelect, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const { focusComposer } = useThreadContext('Thread.Header');
    const handleSelect = useCallback(() => {
      onSelect?.();
      focusComposer();
    }, [onSelect, focusComposer]);

    return (
      <div
        {...Util.composableProps(props, {
          classNames: [
            'grid grid-cols-[var(--dx-rail-size)_1fr_min-content] items-center',
            hoverableControls,
            hoverableFocusedWithinControls,
          ],
        })}
        ref={forwardedRef}
      >
        <div className='flex items-center justify-center'>
          <Button.Root
            iconOnly
            variant='ghost'
            size='sm'
            icon='ph--caret-double-right--regular'
            label={t('select-thread.label')}
            classNames={current ? 'text-accent-text' : 'text-fg-muted'}
            onClick={handleSelect}
          />
        </div>
        <div className='flex items-center overflow-hidden'>
          <p
            role='heading'
            data-testid='thread.heading'
            className={mx(
              'me-2 font-medium truncate italic',
              current ? 'text-accent-text' : 'text-fg-muted',
              detached && 'line-through decoration-1',
            )}
          >
            {title || (timestamp ? <Typography.Timestamp date={timestamp} variant='relative' /> : null)}
          </p>
        </div>
        {controls}
      </div>
    );
  },
);

ThreadHeader.displayName = 'Thread.Header';

//
// Messages
//

/** Where a message stands among its neighbours, which decides what its row shows around the text. */
type MessagePlace = MessageGrouping & {
  /** Drawn above the message: labeled with the date (a new calendar day), or plain (a long gap in the same day). */
  divider?: { label?: string };
  /** What the message replies to; `message` is missing when the thread no longer holds it. */
  reply?: { message?: MessageType.Message };
  /** Whether the avatar rail runs on below the message; false for the last run. */
  continues: boolean;
};

/** Message send time in epoch ms; malformed/missing `created` sorts as if sent at the epoch. */
const messageTime = (message: MessageType.Message): number => {
  const time = Date.parse(message.created);
  return Number.isFinite(time) ? time : 0;
};

/**
 * Places ascending, time-ordered `messages` for `Thread.Messages`, by id:
 * - A day divider (labeled with the calendar date) precedes the first message
 *   of each calendar day.
 * - A plain divider (no label) marks a same-day gap exceeding `gapDividerMs`.
 * - When both would fall on the same message, only the day divider is drawn.
 * - A message from the same sender within `groupWindowMs` of the previous one
 *   joins its group; a divider or a reply always starts a new group.
 */
const placeMessages = (
  messages: readonly MessageType.Message[],
  {
    groupWindowMs,
    dayDivider,
    gapDividerMs,
    dtLocale,
    all = messages,
  }: {
    groupWindowMs: number;
    dayDivider: boolean;
    gapDividerMs: number;
    dtLocale?: Locale;
    /** Where a reply finds what it is to, which a filter may have hidden. */
    all?: readonly MessageType.Message[];
  },
): ReadonlyMap<string, MessagePlace> => {
  const places = new Map<string, MessagePlace>();
  const byId = new Map(all.map((message) => [message.id, message]));
  let group: MessagePlace[] = [];
  let previous: { message: MessageType.Message; place: MessagePlace; time: number; day: number } | undefined;

  for (const message of messages) {
    const time = messageTime(message);
    const day = startOfDay(time).getTime();

    let divider: MessagePlace['divider'];
    if (dayDivider && day !== previous?.day) {
      divider = { label: format(day, 'EEEE, MMMM d', { locale: dtLocale }) };
    } else if (previous && time - previous.time > gapDividerMs) {
      divider = {};
    }

    const reply = message.parentMessage ? { message: byId.get(message.parentMessage) } : undefined;
    const place: MessagePlace = { divider, reply, continues: true };
    if (
      previous &&
      !divider &&
      !reply &&
      senderKey(previous.message) === senderKey(message) &&
      time - previous.time <= groupWindowMs
    ) {
      place.grouped = true;
      previous.place.groupContinues = true;
      group.push(place);
    } else {
      group = [place];
    }

    places.set(message.id, place);
    previous = { message, place, time, day };
  }

  for (const place of group) {
    place.continues = false;
  }

  return places;
};

//
// Divider
//

const ThreadDivider = ({ label }: { label?: string }) =>
  label ? (
    <div className='flex items-center gap-2 px-2 py-2 text-xs text-fg-muted'>
      <div className='h-px grow bg-separator' />
      <span className='shrink-0'>{label}</span>
      <div className='h-px grow bg-separator' />
    </div>
  ) : (
    <div className='px-2 py-2'>
      <div className='h-px bg-separator' />
    </div>
  );

ThreadDivider.displayName = 'Thread.Divider';

const PlacesContext = createContext<{
  places: ReadonlyMap<string, MessagePlace>;
  reactions: ReadonlyMap<string, readonly Reaction[]>;
  /** Scrolls to a message of the thread. */
  onJump?: (message: MessageType.Message) => void;
  /** The message the arrow keys are on. */
  current?: string;
}>({ places: new Map(), reactions: new Map() });

/** One row of the list: the message with whatever its place among the others calls for. */
const ThreadRow = ({ message }: { message: MessageType.Message }) => {
  // Undefined for the frame between a message leaving `messages` and the list hearing of it.
  const { places, reactions, onJump, current } = useContext(PlacesContext);
  const { divider, reply, ...place } = places.get(message.id) ?? { continues: true };
  const original = reply?.message;
  return (
    <>
      {divider && <ThreadDivider label={divider.label} />}
      <Message.Tile
        message={message}
        reactions={reactions.get(message.id)}
        current={message.id === current}
        classNames='hover:bg-hover-surface-subtle'
        quote={
          reply && (
            <Message.Quote
              message={original}
              onSelect={original && onJump && places.has(original.id) ? () => onJump(original) : undefined}
            />
          )
        }
        {...place}
      />
    </>
  );
};

ThreadRow.displayName = 'Thread.Row';

/** Every message is drawn by {@link ThreadRow}, since it may hold more than text (a proposal, an object). */
const renderMessage: MessageRenderer = () => ({ kind: 'custom', key: 'message' });

export type ThreadMessagesProps = Util.ThemedClassName<{
  /** Ascending; a reaction among them shows on the message it is on. */
  messages: readonly MessageType.Message[];
  /** Hides the messages it does not match; undefined shows them all. */
  filter?: (message: MessageType.Message) => boolean;
  /** What to show when the filter hides every message. */
  empty?: ReactNode;
  /** Stable id of the owning thread; another thread opens afresh, at its newest message. */
  id?: string;
  /** Id of a message to scroll to once it is loaded, such as one picked in a companion. */
  jumpTo?: string;
  /** Called when that message has been scrolled to; clear `jumpTo` here, so the same one can be asked for again. */
  onJumped?: () => void;
  /** Estimated height of a message, until it is measured. */
  estimateSize?: number;
  /** Consecutive same-sender messages within this window (ms) share one avatar and heading. */
  groupWindowMs?: number;
  /** Whether to insert a labeled divider before the first message of each calendar day. */
  dayDivider?: boolean;
  /** A same-day gap exceeding this (ms) inserts an unlabeled divider between groups. */
  gapDividerMs?: number;
}>;

const DEFAULT_GROUP_WINDOW_MS = 60_000;
const DEFAULT_GAP_DIVIDER_MS = 3 * 60 * 60 * 1000;

/** The feed's virtualized list, configured for a chat between people: it grows up from the composer. */
const ThreadMessages = ({
  messages: messagesProp,
  filter,
  empty,
  id,
  jumpTo,
  onJumped,
  estimateSize = 64,
  groupWindowMs = DEFAULT_GROUP_WINDOW_MS,
  dayDivider = true,
  gapDividerMs = DEFAULT_GAP_DIVIDER_MS,
  classNames,
}: ThreadMessagesProps) => {
  const { t, dtLocale } = Hooks.useTranslation(translationKey);
  const { messages: all, reactions } = useMemo(() => reduceReactions(messagesProp.filter(Boolean)), [messagesProp]);
  // A message is edited in place, so an edit reaches the filter only through the message itself.
  const [edits, countEdit] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const unsubscribes = filter ? all.map((message) => Obj.subscribe(message, countEdit)) : [];
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [all, filter]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const messages = useMemo(() => (filter ? all.filter(filter) : all), [all, filter, edits]);
  const model = useFeedModel(messages);
  const places = useMemo(
    () => placeMessages(messages, { groupWindowMs, dayDivider, gapDividerMs, dtLocale, all }),
    [messages, all, groupWindowMs, dayDivider, gapDividerMs, dtLocale],
  );

  const controllerRef = useRef<MessageListController>(null);
  const messagesRef = Hooks.useDynamicRef(messages);
  const handleJump = useCallback(
    ({ id }: MessageType.Message) => {
      const index = messagesRef.current.findIndex((message) => message.id === id);
      if (index !== -1) {
        controllerRef.current?.scrollToIndex(index, { align: 'start' });
      }
    },
    [messagesRef],
  );
  useEffect(() => {
    const message = jumpTo && messages.find((message) => message.id === jumpTo);
    if (message) {
      handleJump(message);
      onJumped?.();
    }
  }, [jumpTo, messages, handleJump, onJumped]);
  const [current, setCurrent] = useState<string>();
  const placesContext = useMemo(
    () => ({ places, reactions, onJump: handleJump, current }),
    [places, reactions, handleJump, current],
  );

  return (
    <PlacesContext.Provider value={placesContext}>
      <MessageList.Root
        controllerRef={controllerRef}
        key={id}
        model={model}
        renderer={renderMessage}
        Custom={ThreadRow}
        anchor='end'
        stickyBottom
        followGrowth='any'
        estimateSize={estimateSize}
        current={current}
        onCurrentChange={setCurrent}
      >
        <MessageList.Viewport
          classNames={mx('col-span-2 dx-grow', classNames)}
          gutter='none'
          overlay={
            <>
              {filter && !messages.length && (
                <div role='status' className='dx-cover grid place-items-center text-sm text-fg-muted'>
                  {empty}
                </div>
              )}
              <MessageList.Fade />
              <MessageList.ScrollToBottom label={t('scroll-to-bottom.label')} data-testid='thread.scroll-to-bottom' />
            </>
          }
        />
      </MessageList.Root>
    </PlacesContext.Provider>
  );
};

ThreadMessages.displayName = 'Thread.Messages';

//
// Textbox
//

export type ThreadTextboxProps = MessageMetadata &
  Pick<ChatComposerProps, 'autoFocus' | 'extensions' | 'menu' | 'placeholder'> & {
    /** `message` lines up with the messages above it, behind the author's avatar and without a frame or an emoji button; `field` stands on its own, for a chat. */
    variant?: 'message' | 'field';
    /** Return `true` to accept the message, which clears the text; the composer keeps focus either way. */
    onSend?: (text: string) => boolean;
  };

/** Message composer pinned at the foot of a thread. It also edits a sent message, which it holds in place of the draft. */
const ThreadTextbox = ({
  placeholder,
  autoFocus,
  extensions,
  variant = 'message',
  menu,
  onSend,
  ...metadata
}: ThreadTextboxProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const {
    registerComposerFocus,
    mentions,
    strictMentions,
    resolveLink,
    getMetadata,
    target,
    onTargetChange,
    onMessageUpdate,
    onMessageReply,
  } = useThreadContext('Thread.Textbox');
  const editingMessage = target?.mode === 'edit' ? target.message : undefined;
  const replyingTo = target?.mode === 'reply' ? target.message : undefined;
  const composerRef = useRef<ChatEditorController>(null);
  // A rebuild of the editor (a new mention list, a theme change) starts from the draft rather than dropping it.
  const [draft, setDraft] = useState('');
  const editingId = editingMessage?.id;
  // Held with its message, since another can be picked before this edit has ended.
  const [edit, setEdit] = useState<{ id: string; text: string }>();
  // Each edit has an editor of its own, so that its undo never brings the draft into the message, or the reverse.
  const editorKey = editingId ?? 'draft';
  // The one the caret last moved to: rebuilding it later must not take focus from elsewhere.
  const [focusedKey, setFocusedKey] = useState(editorKey);
  const value = editingMessage ? (edit && edit.id === editingId ? edit.text : getMessageText(editingMessage)) : draft;

  // Expose the composer's focus to Thread.Root so the header caret can focus it.
  useEffect(() => {
    registerComposerFocus(() => composerRef.current?.focus());
    return () => registerComposerFocus(undefined);
  }, [registerComposerFocus]);

  useEffect(() => {
    if (!editingId) {
      return;
    }

    return () => setEdit(undefined);
  }, [editingId]);

  // A reply takes the draft as it is, so there is only the caret to place.
  useEffect(() => {
    if (replyingTo) {
      composerRef.current?.focus();
    }
  }, [replyingTo]);

  const handleCancel = useCallback(() => {
    onTargetChange?.(undefined);
    composerRef.current?.focus();
  }, [onTargetChange]);
  const handleSave = useCallback(
    (text: string) => {
      // An emptied message is kept as it was: removing it is what delete is for.
      if (editingMessage && text.trim()) {
        onMessageUpdate?.(editingMessage.id, text);
        onTargetChange?.(undefined);
      }
      // Not accepted, since accepting clears the text that ending the edit restores.
      return false;
    },
    [editingMessage, onTargetChange, onMessageUpdate],
  );
  const handleReply = useCallback(
    (text: string) => {
      const accepted = !!replyingTo && !!onMessageReply?.(replyingTo.id, text);
      if (accepted) {
        onTargetChange?.(undefined);
      }
      return accepted;
    },
    [replyingTo, onTargetChange, onMessageReply],
  );

  const cancelRef = Hooks.useDynamicRef(target && handleCancel);

  const editorExtensions = useMemo(
    () => [
      command({ mentions, strictMentions }),
      // Ahead of the editor's own Escape, and behind the completion menu's.
      Prec.high(
        keymap.of([
          {
            key: 'Escape',
            run: () => {
              cancelRef.current?.();
              return !!cancelRef.current;
            },
          },
        ]),
      ),
      resolveLink ? objectLinks({ resolve: resolveLink }) : [],
      extensions ?? [],
    ],
    [extensions, mentions, strictMentions, resolveLink, cancelRef],
  );

  return (
    <ChatComposer
      key={editorKey}
      // Addressable: without it a test can only tell the composer from a message body by editor order.
      data-testid='thread.reply'
      variant={variant === 'field' ? 'field' : 'plain'}
      emojiButton={variant === 'field'}
      classNames={variant === 'field' ? 'shrink-0 mx-2 mt-4 mb-2' : 'shrink-0 me-2 my-1'}
      // The caret moves into the edit, and back to the draft after it.
      autoFocus={autoFocus || focusedKey !== editorKey}
      onFocus={() => setFocusedKey(editorKey)}
      extensions={editorExtensions}
      header={
        target && (
          <div
            className={mx(
              'flex items-center pe-1 pt-1 text-xs text-fg-muted',
              variant === 'field' ? 'ps-3' : 'ps-(--dx-rail-size)',
            )}
          >
            <span className='grow truncate'>
              {editingMessage
                ? t('editing-message.label')
                : t('replying-to.label', { name: getMetadata(target.message).authorName ?? t('anonymous.label') })}
            </span>
            {editingMessage && (
              <Button.Root
                data-testid='thread.message.save'
                variant='ghost'
                icon='ph--check--regular'
                iconOnly
                classNames='mx-0!'
                label={t('save-message.label')}
                onClick={() => handleSave(composerRef.current?.getText() ?? '')}
              />
            )}
            <Button.Root
              data-testid='thread.message.cancel'
              variant='ghost'
              icon='ph--x--regular'
              iconOnly
              classNames='mx-0!'
              label={t(editingMessage ? 'cancel-edit.label' : 'cancel-reply.label')}
              onClick={handleCancel}
            />
          </div>
        )
      }
      leading={variant === 'message' && <MessageAvatar {...metadata} classNames='-my-1' />}
      markdown={markdownOptions}
      menu={menu}
      placeholder={placeholder ?? t('message.placeholder')}
      selection={{ anchor: value.length }}
      selectionEnd
      value={value}
      onChange={editingId ? (text) => setEdit({ id: editingId, text }) : setDraft}
      onSubmit={editingMessage ? handleSave : replyingTo ? handleReply : onSend}
      ref={composerRef}
    />
  );
};

ThreadTextbox.displayName = 'Thread.Textbox';

//
// Status
//

export type ThreadStatusProps = Util.ThemedClassName<PropsWithChildren> & {
  activity?: boolean;
};

/** What is going on in the thread, on a line that is there only meanwhile. */
const ThreadStatus = forwardRef<HTMLDivElement, ThreadStatusProps>(
  ({ activity, classNames, children, ...props }, forwardedRef) => {
    return (
      // Stays without activity, since a screen reader only announces what changes in a region it knows.
      <div
        {...props}
        aria-live='polite'
        className={mx(
          'col-start-2 text-xs text-fg-muted',
          activity && 'grid grid-cols-[min-content_1fr] pb-2 pe-2',
          classNames,
        )}
        ref={forwardedRef}
      >
        {activity && (
          <>
            <Icon.Icon icon='ph--spinner--bold' classNames='w-6 h-4 animate-spin-slow' />
            <span className='truncate min-w-0'>{children}</span>
          </>
        )}
      </div>
    );
  },
);

ThreadStatus.displayName = 'Thread.Status';

//
// Thread
//

export const Thread = {
  Root: ThreadRoot,
  Content: ThreadContent,
  Header: ThreadHeader,
  Messages: ThreadMessages,
  Textbox: ThreadTextbox,
  Status: ThreadStatus,
};
