//
// Copyright 2023 DXOS.org
//

import { format } from 'date-fns/format';
import { type Locale } from 'date-fns/locale';
import { startOfDay } from 'date-fns/startOfDay';
import React, {
  type ComponentPropsWithRef,
  type PropsWithChildren,
  type ReactNode,
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Obj } from '@dxos/echo';
import { ChatComposer, type ChatComposerProps, type ChatEditorController } from '@dxos/react-ui-chat';
import { type DndContainerHandler } from '@dxos/react-ui-dnd';
import { SelectionGroupContext, createSelectionGroup } from '@dxos/react-ui-feed';
import { Mosaic, type MosaicTileProps } from '@dxos/react-ui-mosaic';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Typography from '@dxos/react-ui/Typography';
import * as Util from '@dxos/react-ui/Util';
import { type Message as MessageType } from '@dxos/types';
import { objectLinks } from '@dxos/ui-editor';
import { hoverableControlItem, hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';
import { type ComposableProps } from '@dxos/ui-types';

import { translationKey } from '#translations';

import { command } from '../command.ts';
import { ThreadContextProvider, useThreadContext } from '../context.ts';
import { markdownOptions } from '../markdown.ts';
import { Message, MessageAvatar } from '../Message/index.ts';
import { type MessageMetadata, type ThreadContextValue } from '../types.ts';

//
// Root
//

export type ThreadRootProps = PropsWithChildren<
  Omit<ThreadContextValue, 'components'> & Partial<Pick<ThreadContextValue, 'components'>>
>;

/**
 * Headless root of a thread. Provides message-tile context (metadata resolver,
 * injected renderers, callbacks). Requires an ambient `Dnd.Root` ancestor,
 * within which `Thread.Messages` renders its virtual stack. Renders no DOM of
 * its own — wrap the visible thread chrome in `Thread.Content`.
 */
const ThreadRoot = ({
  children,
  getMetadata,
  components,
  identityDid,
  editable,
  mentions,
  strictMentions,
  resolveLink,
  onMessageDelete,
  onAcceptProposal,
  onAcceptChange,
  onRejectChange,
  onMessageSelect,
  currentMessageId,
}: ThreadRootProps) => {
  // Composer focus handler registered by Thread.Textbox; invoked by Thread.Header's caret.
  const composerFocus = useRef<(() => void) | undefined>(undefined);

  const registerComposerFocus = useCallback((focus: (() => void) | undefined) => {
    composerFocus.current = focus;
  }, []);

  const focusComposer = useCallback(() => composerFocus.current?.(), []);

  // Each message is its own editor; the group keeps the thread to one selection.
  const selectionGroup = useMemo(createSelectionGroup, []);

  return (
    <ThreadContextProvider
      getMetadata={getMetadata}
      components={components ?? {}}
      identityDid={identityDid}
      editable={editable}
      mentions={mentions}
      strictMentions={strictMentions}
      resolveLink={resolveLink}
      registerComposerFocus={registerComposerFocus}
      focusComposer={focusComposer}
      onMessageDelete={onMessageDelete}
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
    /** Whether this is the current/selected thread; accents the title. */
    current?: boolean;
    /** Trailing controls rendered in the right column (aligns with message-tile controls). */
    controls?: ReactNode;
    /** Invoked when the caret affordance is activated to select/focus this thread. */
    onSelect?: () => void;
  }>,
  'children'
>;

/**
 * Thread header row: caret (rail) · snippet (content) · controls. Owns its own
 * `[rail · 1fr · controls]` grid so the trailing controls align with message-tile
 * controls (which use the same template) — no grid is leaked in from the caller.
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
            classNames='text-fg-muted'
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

/** A run of consecutive same-sender messages (within the grouping window) rendered as one tile. */
type MessageGroupItem = { kind: 'group'; id: string; messages: MessageType.Message[]; last?: boolean };

/**
 * A divider row between groups: day-labeled (calendar-day boundary) or plain
 * (a same-day gap exceeding `gapDividerMs`). Day boundaries take priority
 * when both coincide on the same message — see `groupMessages`.
 */
type DividerItem = { kind: 'divider'; id: string; label?: string };

type ThreadItem = MessageGroupItem | DividerItem;

const getThreadItemId = (item: ThreadItem) => item.id;

/** Stable per-sender key: prefers the DID, then the (deprecated) identity key, then name/email, else 'anon'. */
const senderKey = (message: MessageType.Message): string =>
  message.sender.identityDid ?? message.sender.identityKey ?? message.sender.name ?? message.sender.email ?? 'anon';

/** Message send time in epoch ms; malformed/missing `created` sorts as if sent at the epoch. */
const messageTime = (message: MessageType.Message): number => {
  const time = Date.parse(message.created);
  return Number.isFinite(time) ? time : 0;
};

/**
 * Preprocesses ascending, time-ordered `messages` into a flat list of divider
 * and group items for `Thread.Messages`'s virtual stack:
 * - A day divider (labeled with the calendar date) precedes the first message
 *   of each calendar day.
 * - A plain divider (no label) marks a same-day gap exceeding `gapDividerMs`.
 * - When both would fall on the same message, only the day divider is emitted.
 * - Consecutive messages from the same sender within `groupWindowMs` of the
 *   previous message in the group are merged into one `MessageGroupItem`; a
 *   divider always starts a new group.
 */
const groupMessages = (
  messages: readonly MessageType.Message[],
  {
    groupWindowMs,
    dayDivider,
    gapDividerMs,
    dtLocale,
  }: { groupWindowMs: number; dayDivider: boolean; gapDividerMs: number; dtLocale?: Locale },
): ThreadItem[] => {
  const items: ThreadItem[] = [];
  let currentGroup: MessageGroupItem | undefined;
  // Tracks the last message appended to `currentGroup`, since `Array.prototype.at(-1)`
  // on `currentGroup.messages` would need a non-null assertion despite `currentGroup`
  // always being non-empty by construction.
  let lastGroupMessage: MessageType.Message | undefined;
  let prevTime: number | undefined;
  let prevDay: number | undefined;

  for (const message of messages) {
    const time = messageTime(message);
    const day = startOfDay(time).getTime();

    const dayBoundary = dayDivider && (prevDay === undefined || day !== prevDay);
    const gapBoundary = !dayBoundary && prevTime !== undefined && time - prevTime > gapDividerMs;

    if (dayBoundary) {
      items.push({
        kind: 'divider',
        id: `divider:day:${day}`,
        label: format(day, 'EEEE, MMMM d', { locale: dtLocale }),
      });
      currentGroup = undefined;
    } else if (gapBoundary) {
      items.push({ kind: 'divider', id: `divider:gap:${time}` });
      currentGroup = undefined;
    }

    const sameSenderAsGroup = currentGroup && lastGroupMessage && senderKey(lastGroupMessage) === senderKey(message);
    const withinGroupWindow = currentGroup && lastGroupMessage && time - messageTime(lastGroupMessage) <= groupWindowMs;

    if (currentGroup && sameSenderAsGroup && withinGroupWindow) {
      currentGroup.messages.push(message);
    } else {
      currentGroup = { kind: 'group', id: Obj.getURI(message), messages: [message] };
      items.push(currentGroup);
    }
    lastGroupMessage = message;

    prevTime = time;
    prevDay = day;
  }

  // The trailing group is the last message tile; suppress its avatar-rail continuation line.
  if (currentGroup) {
    currentGroup.last = true;
  }

  return items;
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

const ThreadItemAdapter = ({ id, data, location, draggable, current, selected }: MosaicTileProps<ThreadItem>) => (
  <Mosaic.Tile id={id} data={data} location={location} draggable={draggable} current={current} selected={selected}>
    {data.kind === 'divider' ? (
      <ThreadDivider label={data.label} />
    ) : (
      <Message.Group messages={data.messages} continues={!data.last} />
    )}
  </Mosaic.Tile>
);

export type ThreadMessagesProps = Util.ThemedClassName<{
  messages: readonly MessageType.Message[];
  /** Stable id of the owning thread; scopes the Mosaic container so multiple threads don't collide. */
  id?: string;
  /** Estimated tile height for the virtualizer. */
  estimateSize?: number;
  currentId?: string;
  /** Consecutive same-sender messages within this window (ms) are merged into one tile. */
  groupWindowMs?: number;
  /** Whether to insert a labeled divider before the first message of each calendar day. */
  dayDivider?: boolean;
  /** A same-day gap exceeding this (ms) inserts an unlabeled divider between groups. */
  gapDividerMs?: number;
}>;

const DEFAULT_GROUP_WINDOW_MS = 60_000;
const DEFAULT_GAP_DIVIDER_MS = 3 * 60 * 60 * 1000;

/** Virtualized stack of message tiles (via Mosaic), within an internal scroll area; it grows up from the composer. */
const ThreadMessages = ({
  messages,
  id,
  estimateSize = 80,
  currentId,
  groupWindowMs = DEFAULT_GROUP_WINDOW_MS,
  dayDivider = true,
  gapDividerMs = DEFAULT_GAP_DIVIDER_MS,
  classNames,
}: ThreadMessagesProps) => {
  const { dtLocale } = Hooks.useTranslation(translationKey);
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  const items = useMemo(
    () => groupMessages(messages.filter(Boolean), { groupWindowMs, dayDivider, gapDividerMs, dtLocale }),
    [messages, groupWindowMs, dayDivider, gapDividerMs, dtLocale],
  );
  // Per-instance id keeps concurrent threads (incl. the same thread mounted twice) distinct in the DnD registry.
  const instanceId = useId();
  const eventHandler = useMemo<DndContainerHandler>(
    () => ({ id: `thread:${id ?? 'anon'}:${instanceId}`, canDrop: () => false }),
    [id, instanceId],
  );

  return (
    <Mosaic.Container
      asChild
      orientation='vertical'
      autoScroll={viewport}
      currentId={currentId}
      eventHandler={eventHandler}
    >
      <ScrollArea.Root classNames={mx('col-span-2 dx-grow', classNames)} orientation='vertical'>
        <ScrollArea.Viewport classNames='flex flex-col' ref={setViewport}>
          <Mosaic.VirtualStack
            anchor='end'
            Tile={ThreadItemAdapter}
            items={items}
            getId={getThreadItemId}
            draggable={false}
            getScrollElement={() => viewport}
            estimateSize={() => estimateSize}
          />
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    </Mosaic.Container>
  );
};

ThreadMessages.displayName = 'Thread.Messages';

//
// Textbox
//

export type ThreadTextboxProps = MessageMetadata &
  Pick<ChatComposerProps, 'autoFocus' | 'extensions' | 'menu' | 'placeholder'> & {
    /** `message` lines up with the messages above it, behind the author's avatar; `field` stands on its own, for a chat. */
    variant?: 'message' | 'field';
    /** Return `true` to accept the message, which clears the text; the composer keeps focus either way. */
    onSend?: (text: string) => boolean;
  };

/** Message composer pinned at the foot of a thread. */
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
  const { registerComposerFocus, mentions, strictMentions, resolveLink } = useThreadContext('Thread.Textbox');
  const composerRef = useRef<ChatEditorController>(null);
  // A rebuild of the editor (a new mention list, a theme change) starts from the draft rather than dropping it.
  const [draft, setDraft] = useState('');

  // Expose the composer's focus to Thread.Root so the header caret can focus it.
  useEffect(() => {
    registerComposerFocus(() => composerRef.current?.focus());
    return () => registerComposerFocus(undefined);
  }, [registerComposerFocus]);

  const editorExtensions = useMemo(
    () => [
      command({ mentions, strictMentions }),
      resolveLink ? objectLinks({ resolve: resolveLink }) : [],
      extensions ?? [],
    ],
    [extensions, mentions, strictMentions, resolveLink],
  );

  return (
    <ChatComposer
      // Addressable: without it a test can only tell the composer from a message body by editor order.
      data-testid='thread.reply'
      classNames={variant === 'field' ? 'shrink-0 mx-2 mt-4 mb-2' : 'shrink-0 me-2 my-1'}
      autoFocus={autoFocus}
      extensions={editorExtensions}
      leading={variant === 'message' && <MessageAvatar {...metadata} classNames='-my-1' />}
      markdown={markdownOptions}
      menu={menu}
      placeholder={placeholder ?? t('message.placeholder')}
      selectionEnd
      value={draft}
      onChange={setDraft}
      onSubmit={onSend}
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

const ThreadStatus = forwardRef<HTMLDivElement, ThreadStatusProps>(
  ({ activity, classNames, children, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    return (
      <div
        {...props}
        className={mx(
          'col-start-2 grid grid-cols-[min-content_1fr_max-content] pb-2 pe-2 text-xs text-fg-muted',
          classNames,
        )}
        ref={forwardedRef}
      >
        <Icon.Icon
          icon='ph--spinner--bold'
          classNames='w-6 h-4 invisible data-[visible=show]:visible animate-spin-slow'
          data-visible={activity ? 'show' : 'hide'}
        />
        <span className='truncate min-w-0' aria-live='polite'>
          {activity ? children : null}
        </span>
        <span className={mx('text-end', hoverableControlItem)}>{t('enter-to-send.message')}</span>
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
