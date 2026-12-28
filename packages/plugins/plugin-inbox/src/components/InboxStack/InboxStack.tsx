//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { type KeyboardEvent, type MouseEvent, forwardRef, useCallback, useMemo, useState } from 'react';

import { type Database, Filter } from '@dxos/echo';
import { type PaginationResult, useQuery } from '@dxos/echo-react';
import { EID } from '@dxos/keys';
import { CardTile, type CardTileMenuItem, ContactAvatar, Row } from '@dxos/react-ui-card';
import { Mosaic, type MosaicTileProps, useMosaicContainer } from '@dxos/react-ui-mosaic';
import { Highlighted, buildSnippet } from '@dxos/react-ui-search';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Focus from '@dxos/react-ui/Focus';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';
import * as Util from '@dxos/react-ui/Util';
import { type Actor, type Message, Person } from '@dxos/types';
import { toHue } from '@dxos/ui-theme';

import { useVisibleTags } from '#hooks';

import { InboxNamespace } from '../../namespace.ts';
import { formatAge, getMessageBodyText, getMessageProps } from '../../util/index.ts';
import { buildContactIndex } from './contact-index.ts';
import { isMessageGroup } from './is-message-group.ts';
import { buildTileMenuItems } from './tile-menu.ts';

export type InboxStackAction =
  // `newPlank` when the gesture asked for its own plank (meta/ctrl click) rather than reusing the
  // one the mailbox keeps for whichever message is being read.
  | { type: 'current'; messageId: string; newPlank?: boolean }
  | { type: 'current-conversation'; conversationId: string; messageId: string }
  | { type: 'select'; messageId: string }
  | { type: 'select-tag'; label: string }
  | { type: 'star'; messageId: string }
  | { type: 'toggle-read'; messageId: string }
  | { type: 'archive'; messageId: string }
  | { type: 'ignore-sender'; messageId: string }
  | { type: 'create-topic'; messageId: string };

export type InboxStackActionHandler = (action: InboxStackAction) => void;

//
// InboxStack
//

/**
 * One entry per tag applied to a message. The shape mirrors the value side of
 * `Mailbox.tags` (label + hue) plus a stable `id` so the UI can dedupe / key chips.
 */
export type InboxStackTag = { id: string; label: string; hue?: string };

/** How far work on a message has come, shown as a row of its own at the end of the card. */
export type InboxStackStatus = { label: string; icon: string };

/** A conversation (email thread) rendered as one stack entry. */
export type MessageGroup = {
  /** Thread id, or the message id for singleton conversations without a thread. */
  id: string;
  /** Messages in the conversation, most recent first. May be a capped preview (see {@link total}). */
  messages: Message.Message[];
  /** Full thread size when `messages` is a capped preview; drives the "+N more" affordance. */
  total?: number;
};

/** A stack entry: an individual message or a conversation group. Entries of both kinds may be mixed. */
export type InboxStackItem = Message.Message | MessageGroup;

/** A run of consecutive entries shown under one heading (e.g. a priority band). */
export type InboxStackSection = { id: string; label: string; hue?: string; count: number };

/** Per-message tag chip atom family; each tile subscribes to just its own message's tags. */
export type MessageTagsFamily = (messageId: string) => Atom.Atom<InboxStackTag[]>;

/** Per-message status atom family; each tile subscribes to just its own message's status. */
export type MessageStatusFamily = (messageId: string) => Atom.Atom<InboxStackStatus | undefined>;

/** Per-message boolean-membership atom family; each tile subscribes to only its own state. */
export type MembershipFamily = (messageId: string) => Atom.Atom<boolean>;

/** Per-message starred atom family; each tile subscribes to just its own star state. */
export type StarredFamily = MembershipFamily;

const EMPTY_TAGS_ATOM = Atom.make((): InboxStackTag[] => []);

const NO_STATUS_ATOM = Atom.make((): InboxStackStatus | undefined => undefined);

const NOT_STARRED_ATOM = Atom.make(() => false);

/**
 * Resolves any sender's contact from ONE query of the space's people, so a list of tiles costs a
 * single query rather than one per row (which is why the tiles were previously contact-blind).
 */
export const useContactLookup = (db?: Database.Database) => {
  const people = useQuery(db, Filter.type(Person.Person));
  return useMemo(() => {
    if (!db) {
      return undefined;
    }
    const byEmail = buildContactIndex(people);
    return (actor: Actor.Actor) => (actor.email ? byEmail.get(actor.email.toLowerCase()) : undefined);
  }, [db, people]);
};

export type InboxStackProps = {
  id: string;
  /** Stack entries in display order: individual messages, conversation groups, or a mix. */
  items?: InboxStackItem[];
  /** Per-message tag chip atom family; each tile subscribes to only its own message's tags. */
  tagsAtom?: MessageTagsFamily;
  /** Per-message status atom family; omitted, cards show no status row. A conversation shows its latest message's. */
  statusAtom?: MessageStatusFamily;
  currentId?: string;
  /** IDs of selected messages (forwarded to Mosaic so `aria-selected` fires `dx-selected`). */
  selectedIds?: ReadonlySet<string>;
  /** Per-message starred atom family; each tile subscribes to only its own star state. */
  starredAtom?: StarredFamily;
  /**
   * Per-message `inbox`-membership atom family. Drives the archive menu item's direction — archiving
   * is that tag coming off, so the same entry restores a message that no longer carries it.
   */
  inboxAtom?: MembershipFamily;
  /** Per-message `unread`-membership atom family; omitted, cards show no read state. */
  unreadAtom?: MembershipFamily;
  /**
   * When `messages` is a lazily-loaded window (see `usePagination`), drives loading more
   * older messages as the user scrolls toward the loaded end. Accepts `usePagination`'s full
   * result directly (its `items` field is unused here) so callers can pass it through without
   * destructuring and re-bundling it themselves, which would defeat its referential stability.
   */
  pagination?: PaginationResult<unknown>;
  /** Renders a spinner after the last item while a page loads (at the top when the list is empty). */
  loading?: boolean;
  /** Show the archive / move-to-inbox tile menu item. Off by default (only the mailbox handles `archive`). */
  enableArchive?: boolean;
  /**
   * Show the "Ignore sender" tile menu item. Off by default — only the mailbox view handles the
   * `ignore-sender` action, so other consumers (e.g. drafts) must not render a no-op menu item.
   */
  enableIgnoreSender?: boolean;
  /** Show the "Create Project" tile menu item. Off by default (only the mailbox handles `create-topic`). */
  enableCreateTopic?: boolean;
  /** Active mailbox search term; when set, tiles render a highlighted best-match snippet instead of the default preview. */
  searchQuery?: string;
  /**
   * Resolves each sender's contact for the whole list from ONE query, rather than a query hook per
   * row: passing it makes every tile's avatar interactive (hover card / create contact) at list cost.
   */
  db?: Database.Database;
  /** Creates the Person for a sender the space does not know (the avatar's hover affordance). */
  onContactCreate?: (actor: Actor.Actor) => void;
  /**
   * The heading an entry sits under; consecutive entries with the same section id share one heading,
   * drawn above the first of them. `items` must already be ordered by section.
   */
  getSection?: (item: InboxStackItem) => InboxStackSection | undefined;
  /** Slides tiles to their new place when the order changes (e.g. after triage regroups the list). */
  animateReorder?: boolean;
  onAction?: InboxStackActionHandler;
};

/**
 * Card-based message stack component using mosaic layout.
 */
export const InboxStack = Util.composable<HTMLDivElement, InboxStackProps>(
  (
    {
      items,
      tagsAtom,
      statusAtom,
      currentId,
      selectedIds,
      starredAtom,
      inboxAtom,
      unreadAtom,
      pagination,
      loading,
      enableArchive,
      enableIgnoreSender,
      enableCreateTopic,
      searchQuery,
      db,
      onContactCreate,
      getSection,
      animateReorder,
      onAction,
      ...props
    },
    forwardedRef,
  ) => {
    const [viewport, setViewport] = useState<HTMLElement | null>(null);
    const getContact = useContactLookup(db);

    const tileItems = useMemo(
      () =>
        items?.map((item, index): StackTileData => {
          const section = getSection?.(item);
          const previous = index > 0 ? getSection?.(items[index - 1]) : undefined;
          // Only the first entry of a run draws the heading.
          const heading = section && section.id !== previous?.id ? { section } : {};
          return {
            ...heading,
            ...toStackTileData(item, {
              tagsAtom,
              statusAtom,
              starredAtom,
              inboxAtom,
              unreadAtom,
              enableArchive,
              enableIgnoreSender,
              enableCreateTopic,
              searchQuery,
              getContact,
              onContactCreate,
              onAction,
            }),
          };
        }),
      [
        items,
        getSection,
        tagsAtom,
        statusAtom,
        starredAtom,
        inboxAtom,
        unreadAtom,
        enableArchive,
        enableIgnoreSender,
        enableCreateTopic,
        searchQuery,
        getContact,
        onContactCreate,
        onAction,
      ],
    );

    // The incoming `currentId` is a message ID (set when a specific message becomes selected),
    // but conversation tiles are keyed by conversation ID. Map the message ID up to its enclosing
    // conversation so the tile actually lights up. Without this, `aria-current` is never set on a
    // conversation tile and `dx-current`'s background never appears (especially visible when the
    // Card has `border={false}` and no default surface).
    const resolveTileId = useCallback(
      (id: string) => {
        for (const item of items ?? []) {
          if (isMessageGroup(item) && (item.id === id || item.messages.some((message) => message.id === id))) {
            return item.id;
          }
        }
        return id;
      },
      [items],
    );

    const effectiveCurrentId = useMemo(
      () => (currentId ? resolveTileId(currentId) : currentId),
      [resolveTileId, currentId],
    );

    // Conversation tiles are keyed by conversation id, so map selected message ids up to their
    // enclosing conversation — otherwise controlled `aria-selected`/`dx-selected` never matches.
    const effectiveSelectedIds = useMemo(
      () => (selectedIds ? new Set(Array.from(selectedIds, resolveTileId)) : selectedIds),
      [resolveTileId, selectedIds],
    );

    const handleCurrentChange = useCallback(
      (id: string | undefined) => {
        if (id) {
          onAction?.({
            type: 'current',
            messageId: id,
          });
        }
      },
      [onAction],
    );

    const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.click();
      }
    }, []);

    const getItemId = getStackTileId;

    // Click / Enter select the tile's message (a conversation's latest), as they make it current; the action handler
    // resolves message ids, not conversation ids.
    const itemProps = useCallback(
      (tileId: string) => ({
        'aria-selected': effectiveSelectedIds ? effectiveSelectedIds.has(tileId) : undefined,
        'onActivate': () => {
          const item = tileItems?.find((item) => getItemId(item) === tileId);
          const messageId = item && ('message' in item ? item.message.id : item.messages[0]?.id);
          if (messageId) {
            onAction?.({ type: 'select', messageId });
          }
        },
      }),
      [effectiveSelectedIds, tileItems, getItemId, onAction],
    );

    return (
      <Focus.Group asChild {...Util.composableProps(props)} onKeyDown={handleKeyDown} ref={forwardedRef}>
        <Mosaic.Container
          asChild
          withFocus
          currentId={effectiveCurrentId}
          onCurrentChange={handleCurrentChange}
          itemProps={itemProps}
        >
          <ScrollArea.Root width='regular'>
            <ScrollArea.Viewport classNames='p-2' ref={setViewport}>
              <Mosaic.VirtualStack
                Tile={StackTile}
                items={tileItems}
                draggable={false}
                getId={getItemId}
                getScrollElement={() => viewport}
                estimateSize={() => 150}
                gap={8}
                inset={false}
                pagination={pagination}
                animateReorder={animateReorder}
              />
              {loading && (
                <Layout.Grid role='status' center classNames='px-2 py-3'>
                  <Icon.Icon
                    icon='ph--spinner-gap--regular'
                    size='lg'
                    classNames='[animation:spin_1s_linear_infinite]'
                    tone='subtle'
                  />
                </Layout.Grid>
              )}
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Mosaic.Container>
      </Focus.Group>
    );
  },
);

InboxStack.displayName = 'InboxStack';

//
// StackTile
//

/** A stack entry as its tile renders it: the entry plus the list-level state and callbacks it needs. */
export type StackTileData = MessageTileData | ConversationTileData;

/** The list-level state and callbacks every tile receives (see {@link InboxStackProps}). */
export type StackTileOptions = Pick<
  InboxStackProps,
  | 'tagsAtom'
  | 'statusAtom'
  | 'starredAtom'
  | 'inboxAtom'
  | 'unreadAtom'
  | 'enableArchive'
  | 'enableIgnoreSender'
  | 'enableCreateTopic'
  | 'searchQuery'
  | 'onContactCreate'
  | 'onAction'
> & {
  getContact?: (actor: Actor.Actor) => EID.EID | undefined;
  /** Leads each card with its sender (avatar, name, date) and puts the subject on the line below. */
  senderFirst?: boolean;
};

/** A tile's id: its conversation's id, or its message's. */
export const getStackTileId = (data: StackTileData): string =>
  'conversationId' in data ? data.conversationId : data.message.id;

/** Builds the tile data for one stack entry; shared by every layout that renders mailbox tiles. */
export const toStackTileData = (
  item: InboxStackItem,
  { tagsAtom, statusAtom, starredAtom, inboxAtom, unreadAtom, ...options }: StackTileOptions,
): StackTileData =>
  isMessageGroup(item)
    ? {
        ...options,
        conversationId: item.id,
        messages: item.messages,
        total: item.total,
        // Conversations show the latest message; star reflects/toggles that message.
        statusAtom: statusAtom?.(item.messages[0]?.id),
        starredAtom: starredAtom?.(item.messages[0]?.id),
        inboxAtom: inboxAtom?.(item.messages[0]?.id),
        unreadAtom: unreadAtom?.(item.messages[0]?.id),
      }
    : {
        ...options,
        message: item,
        tagsAtom: tagsAtom?.(item.id),
        statusAtom: statusAtom?.(item.id),
        starredAtom: starredAtom?.(item.id),
        inboxAtom: inboxAtom?.(item.id),
        unreadAtom: unreadAtom?.(item.id),
      };

type StackTileProps = Pick<MosaicTileProps<StackTileData>, 'data' | 'location' | 'current' | 'binding' | 'draggable'>;

/** Dispatches on the entry kind: message entries render a message tile, groups a conversation tile. */
export const StackTile = forwardRef<HTMLDivElement, StackTileProps>(
  ({ data, location, current, binding, draggable }, forwardedRef) => {
    const tile =
      'message' in data ? (
        <MessageTile
          ref={forwardedRef}
          data={data}
          location={location}
          current={current}
          binding={binding}
          draggable={draggable}
        />
      ) : (
        <ConversationTile
          ref={forwardedRef}
          data={data}
          location={location}
          current={current}
          binding={binding}
          draggable={draggable}
        />
      );
    return data.section ? (
      <>
        <SectionHeading section={data.section} />
        {tile}
      </>
    ) : (
      tile
    );
  },
);

StackTile.displayName = 'StackTile';

/** The heading drawn above the first tile of a section. */
const SectionHeading = ({ section }: { section: InboxStackSection }) => (
  <div
    role='heading'
    aria-level={3}
    className='flex items-center gap-2 px-1 pt-2 pb-2'
    data-testid='inbox.section'
    data-section={section.id}
  >
    <Tag.Tag hue={toHue(section.hue)}>{section.label}</Tag.Tag>
    <span className='text-sm text-description'>{section.count}</span>
  </div>
);

//
// MessageTile
//

/** Set on the first tile of a section, which draws its heading. */
type SectionData = { section?: InboxStackSection };

type MessageTileData = SectionData & {
  message: Message.Message;
  tagsAtom?: Atom.Atom<InboxStackTag[]>;
  statusAtom?: Atom.Atom<InboxStackStatus | undefined>;
  starredAtom?: Atom.Atom<boolean>;
  inboxAtom?: Atom.Atom<boolean>;
  unreadAtom?: Atom.Atom<boolean>;
  enableArchive?: boolean;
  enableIgnoreSender?: boolean;
  enableCreateTopic?: boolean;
  /** Active mailbox search term; when set, the tile renders a highlighted best-match snippet. */
  searchQuery?: string;
  /** List-level contact lookup (see `InboxStackProps.db`). */
  getContact?: (actor: Actor.Actor) => EID.EID | undefined;
  onContactCreate?: (actor: Actor.Actor) => void;
  /** See {@link StackTileOptions.senderFirst}. */
  senderFirst?: boolean;
  onAction?: InboxStackActionHandler;
};

type MessageTileProps = Pick<
  MosaicTileProps<MessageTileData>,
  'data' | 'location' | 'current' | 'binding' | 'draggable'
>;

const MessageTile = forwardRef<HTMLDivElement, MessageTileProps>(
  ({ data, location, current, binding, draggable }, forwardedRef) => {
    const {
      message,
      tagsAtom,
      statusAtom,
      starredAtom,
      inboxAtom,
      unreadAtom,
      enableArchive,
      enableIgnoreSender,
      enableCreateTopic,
      searchQuery,
      getContact,
      onContactCreate,
      senderFirst,
      onAction,
    } = data;
    const { from, date, subject, snippet } = getMessageProps(message, new Date(), { compact: true });
    const { setCurrentId } = useMosaicContainer('MessageTile');
    const tags = useAtomValue(tagsAtom ?? EMPTY_TAGS_ATOM);
    const starred = useAtomValue(starredAtom ?? NOT_STARRED_ATOM);
    const inInbox = useAtomValue(inboxAtom ?? NOT_STARRED_ATOM);
    const unreadValue = useAtomValue(unreadAtom ?? NOT_STARRED_ATOM);
    const unread = unreadAtom ? unreadValue : undefined;
    const messageTags = useVisibleTags(tags);

    // Click / Enter commit current; the container's `itemProps` selects. Arrow keys only move
    // focus (Focus.Item's onCurrentChange fires on click/Enter, not on focus
    // change), so they don't select.
    const handleCurrentChange = useCallback(() => {
      setCurrentId(message.id);
    }, [message.id, setCurrentId]);

    const handleAvatarClick = useCallback(
      (event: MouseEvent) => {
        event.stopPropagation();
        onAction?.({ type: 'select', messageId: message.id });
      },
      [message.id, onAction],
    );

    const handleToggleStar = useCallback(
      () => onAction?.({ type: 'star', messageId: message.id }),
      [message.id, onAction],
    );
    const handleToggleRead = useCallback(
      () => onAction?.({ type: 'toggle-read', messageId: message.id }),
      [message.id, onAction],
    );

    const handleTagClick = useCallback((label: string) => onAction?.({ type: 'select-tag', label }), [onAction]);

    const searchSnippet = useMemo(
      () =>
        searchQuery && message.blocks?.length ? buildSnippet(getMessageBodyText(message), searchQuery) : undefined,
      [message, searchQuery],
    );

    const menuItems = useMemo(
      () =>
        buildTileMenuItems({
          messageId: message.id,
          senderEmail: message.sender?.email,
          inInbox,
          enableArchive,
          enableIgnoreSender,
          enableCreateTopic,
          onAction,
        }),
      [enableArchive, inInbox, enableIgnoreSender, enableCreateTopic, onAction, message.sender?.email, message.id],
    );

    return (
      <CardTile.Root
        ref={forwardedRef}
        id={message.id}
        data={data}
        location={location}
        binding={binding}
        draggable={draggable}
        current={current}
        onCurrentChange={handleCurrentChange}
        data-testid='inbox.message.row'
      >
        {senderFirst ? (
          <SenderHeader
            actor={message.sender}
            from={from}
            created={message.created}
            subject={subject}
            menuItems={menuItems}
            starred={starred}
            getContact={getContact}
            onContactCreate={onContactCreate}
            onToggleStar={onAction ? handleToggleStar : undefined}
          />
        ) : (
          <CardTile.Header
            menu
            menuItems={menuItems}
            starred={starred}
            onToggleStar={onAction ? handleToggleStar : undefined}
            title={
              <>
                <span className='grow truncate font-medium'>{subject}</span>
                <span className='text-xs text-fg-muted whitespace-nowrap shrink-0'>{date}</span>
              </>
            }
          />
        )}
        <Card.Body>
          {!senderFirst && (
            <Row.Person
              actor={message.sender}
              role='from'
              getContact={getContact}
              onContactCreate={onContactCreate}
              onClick={handleAvatarClick}
            />
          )}
          {/* A message with body text always has a truthy `snippet` (`properties.snippet ?? first text block`), so gating the search snippet on `snippet` is safe. */}
          {snippet && (
            <Card.Row leading={<ReadStateIcon unread={unread} onToggle={onAction ? handleToggleRead : undefined} />}>
              <Card.Text variant='muted' lines={senderFirst ? SENDER_FIRST_SNIPPET_LINES : undefined}>
                {searchQuery && searchSnippet ? <Highlighted text={searchSnippet} query={searchQuery} /> : snippet}
              </Card.Text>
            </Card.Row>
          )}
          <Row.Tags tags={messageTags} onTagClick={handleTagClick} />
          <StatusRow statusAtom={statusAtom} />
        </Card.Body>
      </CardTile.Root>
    );
  },
);

MessageTile.displayName = 'MessageTile';

//
// ConversationTile
//

type ConversationTileData = SectionData & {
  conversationId: string;
  messages: Message.Message[];
  /** Full thread size when `messages` is a capped preview; drives the "+N more" affordance. */
  total?: number;
  statusAtom?: Atom.Atom<InboxStackStatus | undefined>;
  starredAtom?: Atom.Atom<boolean>;
  inboxAtom?: Atom.Atom<boolean>;
  unreadAtom?: Atom.Atom<boolean>;
  enableArchive?: boolean;
  enableIgnoreSender?: boolean;
  enableCreateTopic?: boolean;
  /** Active mailbox search term; when set, each message's snippet renders a highlighted best-match. */
  searchQuery?: string;
  /** List-level contact lookup (see `InboxStackProps.db`). */
  getContact?: (actor: Actor.Actor) => EID.EID | undefined;
  onContactCreate?: (actor: Actor.Actor) => void;
  /** See {@link StackTileOptions.senderFirst}. */
  senderFirst?: boolean;
  onAction?: InboxStackActionHandler;
};

type ConversationTileProps = Pick<
  MosaicTileProps<ConversationTileData>,
  'data' | 'location' | 'current' | 'binding' | 'draggable'
>;

const ConversationTile = forwardRef<HTMLDivElement, ConversationTileProps>(
  ({ data, location, current, binding, draggable }, forwardedRef) => {
    const {
      conversationId,
      messages,
      total,
      statusAtom,
      starredAtom,
      inboxAtom,
      unreadAtom,
      enableArchive,
      enableIgnoreSender,
      enableCreateTopic,
      searchQuery,
      getContact,
      onContactCreate,
      senderFirst,
      onAction,
    } = data;
    const latest = messages[0];
    // `messages` is already the capped preview; `total` (when larger) is the full thread size.
    const remaining = total !== undefined ? total - messages.length : 0;
    const starred = useAtomValue(starredAtom ?? NOT_STARRED_ATOM);
    const inInbox = useAtomValue(inboxAtom ?? NOT_STARRED_ATOM);
    const unreadValue = useAtomValue(unreadAtom ?? NOT_STARRED_ATOM);
    const unread = unreadAtom ? unreadValue : undefined;
    const { subject, from, date } = getMessageProps(latest, new Date(), { compact: true, time: true });
    const { setCurrentId } = useMosaicContainer('ConversationTile');

    // Click / Enter commit current + selection using the LATEST message's ID, not
    // the conversationId. The parent's action handler resolves `messageId` against the
    // flat message list, so passing a conversationId would cause an `invariant` to
    // fire. InboxStack maps the message ID back up to the enclosing conversation
    // when computing `effectiveCurrentId` so the tile still lights up.
    const handleCurrentChange = useCallback(() => {
      setCurrentId(latest.id);
    }, [latest.id, setCurrentId]);

    const handleConversationClick = useCallback(
      (event: MouseEvent) => {
        event.stopPropagation();
        onAction?.({ type: 'current-conversation', conversationId, messageId: latest.id });
      },
      [conversationId, latest.id, onAction],
    );

    const handleMessageClick = useCallback(
      (event: MouseEvent, messageId: string) => {
        // Stopped so the tile does not also open the whole conversation; the tile's current/selected update is made here.
        event.stopPropagation();
        handleCurrentChange();
        onAction?.({ type: 'current', messageId, newPlank: event.metaKey || event.ctrlKey });
      },
      [handleCurrentChange, onAction],
    );

    const handleToggleRead = useCallback(
      () => onAction?.({ type: 'toggle-read', messageId: latest.id }),
      [latest.id, onAction],
    );
    const handleToggleStar = useCallback(
      () => onAction?.({ type: 'star', messageId: latest.id }),
      [latest.id, onAction],
    );

    // Acts on the latest message, as the star does — the conversation is represented by it everywhere else in this tile.
    const menuItems = buildTileMenuItems({
      messageId: latest.id,
      senderEmail: latest.sender?.email,
      inInbox,
      enableArchive,
      enableIgnoreSender,
      enableCreateTopic,
      onAction,
    });

    return (
      <CardTile.Root
        ref={forwardedRef}
        id={conversationId}
        data={data}
        location={location}
        binding={binding}
        draggable={draggable}
        current={current}
        onCurrentChange={handleCurrentChange}
        onClick={handleConversationClick}
        data-testid='inbox.conversation.row'
      >
        {senderFirst ? (
          <SenderHeader
            actor={latest.sender}
            from={from}
            created={latest.created}
            subject={subject}
            menuItems={menuItems}
            starred={starred}
            getContact={getContact}
            onContactCreate={onContactCreate}
            onToggleStar={onAction ? handleToggleStar : undefined}
          />
        ) : (
          <CardTile.Header
            menu
            menuItems={menuItems}
            starred={starred}
            onToggleStar={onAction ? handleToggleStar : undefined}
            title={
              <>
                <span className='grow truncate font-medium'>{subject}</span>
                {/* In the title: each body row leads with its sender's avatar, so the gutter has no free slot. */}
                <ReadStateIcon unread={unread} onToggle={onAction ? handleToggleRead : undefined} />
              </>
            }
          />
        )}
        <Card.Body>
          {messages.map((message, index) =>
            // The header already names the latest message's sender, so its row keeps only the snippet.
            senderFirst && index === 0 ? (
              <LatestSnippetRow
                key={message.id}
                message={message}
                unread={unread}
                onToggleRead={onAction ? handleToggleRead : undefined}
                searchQuery={searchQuery}
                onMessageClick={handleMessageClick}
              />
            ) : (
              <ConversationMessageRow
                key={message.id}
                message={message}
                searchQuery={searchQuery}
                getContact={getContact}
                onContactCreate={onContactCreate}
                onMessageClick={handleMessageClick}
              />
            ),
          )}
          {remaining > 0 && (
            <Card.Row>
              <Card.Text variant='muted'>{`+${remaining} more`}</Card.Text>
            </Card.Row>
          )}
          <StatusRow statusAtom={statusAtom} />
        </Card.Body>
      </CardTile.Root>
    );
  },
);

ConversationTile.displayName = 'ConversationTile';

//
// StatusRow
//

type StatusRowProps = Pick<MessageTileData, 'statusAtom'>;

const StatusRow = ({ statusAtom }: StatusRowProps) => {
  const status = useAtomValue(statusAtom ?? NO_STATUS_ATOM);
  return (
    status && (
      <Card.Row icon={status.icon} data-testid='inbox.message.status'>
        <Card.Text variant='muted'>{status.label}</Card.Text>
      </Card.Row>
    )
  );
};

//
// SenderHeader
//

/** Snippet lines on a sender-first (board) card: sorting by topic needs more of the body than the list shows. */
const SENDER_FIRST_SNIPPET_LINES = 3;

type SenderHeaderProps = {
  actor?: Actor.Actor;
  from?: string;
  /** The message's ISO timestamp, shown as its age. */
  created?: string;
  subject: string;
  starred?: boolean;
  menuItems?: CardTileMenuItem[];
  getContact?: (actor: Actor.Actor) => EID.EID | undefined;
  onContactCreate?: (actor: Actor.Actor) => void;
  onToggleStar?: () => void;
};

/** A card's first two lines when it leads with its sender: avatar · sender · date, then star · subject. */
const SenderHeader = ({
  actor,
  from,
  created,
  subject,
  starred,
  menuItems,
  getContact,
  onContactCreate,
  onToggleStar,
}: SenderHeaderProps) => (
  <>
    <CardTile.Header
      menu
      menuItems={menuItems}
      leading={
        // An empty cell rather than `undefined`, which would put the header's default star here beside the one below.
        actor ? <ContactAvatar actor={actor} getContact={getContact} onContactCreate={onContactCreate} /> : <span />
      }
      title={
        <>
          <span className='grow truncate'>{from}</span>
          {created && (
            <span className='text-xs text-fg-muted whitespace-nowrap shrink-0'>
              {formatAge(new Date(created), new Date())}
            </span>
          )}
        </>
      }
    />
    <Card.Row leading={<Row.Star starred={starred} onToggle={onToggleStar} />}>
      <span className='truncate font-medium'>{subject}</span>
    </Card.Row>
  </>
);

//
// ReadStateIcon
//

type ReadStateIconProps = {
  unread?: boolean;
  /** Toggles read state; without it the icon is not a button. */
  onToggle?: () => void;
};

/**
 * An open envelope for an unread message, a subdued closed one once it is read; nothing when unknown.
 * With `onToggle` it is a button, stopping the click so marking read does not also open the card.
 */
const ReadStateIcon = ({ unread, onToggle }: ReadStateIconProps) => {
  const { t } = Hooks.useTranslation(InboxNamespace.key);
  const handleClick = useCallback(
    (event: MouseEvent) => {
      event.stopPropagation();
      onToggle?.();
    },
    [onToggle],
  );
  if (unread === undefined) {
    return null;
  }

  const icon = unread ? 'ph--envelope-simple-open--regular' : 'ph--envelope-simple--regular';
  const testId = unread ? 'inbox.message.unread' : 'inbox.message.read';
  return onToggle ? (
    <Button.Root
      iconOnly
      variant='ghost'
      icon={icon}
      iconClassNames={unread ? undefined : 'text-fg-subtle'}
      label={t(unread ? 'message-mark-read.label' : 'message-mark-unread.label')}
      onClick={handleClick}
      data-testid={testId}
    />
  ) : (
    <Icon.Icon icon={icon} tone={unread ? undefined : 'subtle'} classNames='shrink-0' data-testid={testId} />
  );
};

//
// LatestSnippetRow
//

type LatestSnippetRowProps = Pick<ConversationMessageRowProps, 'message' | 'searchQuery' | 'onMessageClick'> & {
  unread?: boolean;
  onToggleRead?: () => void;
};

/** The latest message's snippet alone, under a {@link SenderHeader} that already names its sender and date. */
const LatestSnippetRow = ({ message, unread, onToggleRead, searchQuery, onMessageClick }: LatestSnippetRowProps) => {
  const { snippet } = getMessageProps(message, new Date(), { compact: true });
  const searchSnippet = useMemo(
    () => (searchQuery && message.blocks?.length ? buildSnippet(getMessageBodyText(message), searchQuery) : undefined),
    [message, searchQuery],
  );
  if (!snippet) {
    return null;
  }

  return (
    <Card.Row leading={<ReadStateIcon unread={unread} onToggle={onToggleRead} />}>
      <Card.Text
        variant='muted'
        lines={SENDER_FIRST_SNIPPET_LINES}
        classNames='dx-link-hover cursor-pointer'
        onClick={(event) => onMessageClick(event, message.id)}
      >
        {searchQuery && searchSnippet ? <Highlighted text={searchSnippet} query={searchQuery} /> : snippet}
      </Card.Text>
    </Card.Row>
  );
};

//
// ConversationMessageRow
//

type ConversationMessageRowProps = {
  message: Message.Message;
  /** Active mailbox search term; when set, renders a highlighted best-match snippet. */
  searchQuery?: string;
  /** List-level contact lookup (see `InboxStackProps.db`). */
  getContact?: (actor: Actor.Actor) => EID.EID | undefined;
  onContactCreate?: (actor: Actor.Actor) => void;
  onMessageClick: (event: MouseEvent, messageId: string) => void;
};

/**
 * One message row within a {@link ConversationTile}. Extracted so the search snippet can be
 * memoized per message via `useMemo` — inlining it in the `messages.map` would recompute the
 * snippet on every keystroke for every message in the conversation.
 */
const ConversationMessageRow = ({
  message,
  searchQuery,
  getContact,
  onContactCreate,
  onMessageClick,
}: ConversationMessageRowProps) => {
  const { from, date, snippet } = getMessageProps(message, new Date(), { compact: true, time: true });
  const searchSnippet = useMemo(
    () => (searchQuery && message.blocks?.length ? buildSnippet(getMessageBodyText(message), searchQuery) : undefined),
    [message, searchQuery],
  );

  return (
    <Card.Row
      classNames='items-start'
      leading={<ContactAvatar actor={message.sender} getContact={getContact} onContactCreate={onContactCreate} />}
    >
      {/* Text, not buttons: the tile is the stack's one focus stop, so the arrows move between tiles; a click still opens
          this message. */}
      <div className='flex flex-col cursor-pointer' onClick={(event) => onMessageClick(event, message.id)}>
        <div className='flex items-center w-full h-8 text-start text-sm'>
          <span className='truncate'>{from}</span>
          <span className='ml-auto ps-2 text-xs text-info-text whitespace-nowrap shrink-0'>{date}</span>
        </div>
        {snippet && (
          <div className='text-start text-sm text-fg-muted line-clamp-2 dx-link-hover'>
            {searchQuery && searchSnippet ? <Highlighted text={searchSnippet} query={searchQuery} /> : snippet}
          </div>
        )}
      </div>
    </Card.Row>
  );
};

ConversationMessageRow.displayName = 'ConversationMessageRow';
