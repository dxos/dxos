//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';
import { useCallback, useMemo, useRef } from 'react';

import { Database, Filter, Query, type QueryAST, type Tag } from '@dxos/echo';
import { useObjectValue } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type EntityId } from '@dxos/keys';
import { log } from '@dxos/log';
import { ViewState } from '@dxos/react-ui-attention';
import * as Hooks from '@dxos/react-ui/Hooks';
import { TagIndex } from '@dxos/schema';
import { Message } from '@dxos/types';

import { type InboxStackItem, type TopicColumn, UNSORTED_COLUMN_ID, isMessageGroup } from '#components';
import { type Mailbox, Topics } from '#types';

import { InboxNamespace } from '../../namespace.ts';
import { getMessageProps } from '../../util/index.ts';

export const MAILBOX_LAYOUTS = ['list', 'board'] as const;

/** `list`: the time-ordered stack; `board`: topic columns (see `TopicBoard`). */
export type MailboxLayout = (typeof MAILBOX_LAYOUTS)[number];

/**
 * The mailbox layout as per-view UI state, keyed by the article's attendable id and kept in
 * localStorage, so each mailbox view reopens in the layout it was left in.
 */
export const mailboxLayoutAspect: ViewState.Aspect<MailboxLayout> = ViewState.define<MailboxLayout>({
  key: 'inbox-mailbox-layout',
  backend: 'local',
  schema: Schema.Literals(MAILBOX_LAYOUTS),
  defaultValue: () => 'list',
});

const EMPTY_MEMBERS_ATOM = Atom.make((): ReadonlyMap<string, readonly EntityId[]> => new Map());

const getPreviewIds = (item: InboxStackItem): string[] =>
  isMessageGroup(item) ? item.messages.map((message) => message.id) : [item.id];

export type UseTopicBoardOptions = {
  mailbox: Mailbox.Mailbox;
  db?: Database.Database;
  tagIndex?: TagIndex.TagIndex;
  tagMap: Tag.Map;
  /** The loaded entries, in display order. */
  items: InboxStackItem[];
  /** Where a conversation's messages live, to retag the ones beyond its card's preview. */
  scopes?: QueryAST.Scope[];
};

/**
 * The mailbox's topic columns over the loaded entries, and the handlers that move conversations
 * between them and rearrange them.
 */
export const useTopicBoard = ({ mailbox, db, tagIndex, tagMap, items, scopes }: UseTopicBoardOptions) => {
  const { t } = Hooks.useTranslation(InboxNamespace.key);

  const mailboxValue = useObjectValue(mailbox);
  const topicTags = useMemo(
    () => Topics.getTags(mailbox),
    // Re-read when the mailbox changes (a topic added, removed or moved) or a tag loads or is relabelled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mailbox, mailboxValue, tagMap],
  );
  const topicUris = useMemo(() => topicTags.map(Topics.getUri), [topicTags]);
  const topicUrisKey = topicUris.join(',');

  const membersAtom = useMemo(
    () =>
      tagIndex
        ? Atom.make(
            (get): ReadonlyMap<string, readonly EntityId[]> =>
              new Map(topicUris.map((uri) => [uri, get(TagIndex.taggedIdsAtom(tagIndex, uri))])),
          )
        : EMPTY_MEMBERS_ATOM,
    // topicUris is a fresh array each render; key on its contents (topicUrisKey) instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tagIndex, topicUrisKey],
  );
  const members = useAtomValue(membersAtom);

  const columns = useMemo<TopicColumn[]>(() => {
    const { unsorted, topics } = Topics.allocate(items, topicUris, members, getPreviewIds);
    return [
      { id: UNSORTED_COLUMN_ID, kind: 'unsorted', label: t('topic-board-unsorted-column.label'), items: unsorted },
      ...topicTags.map((tag, index): TopicColumn => ({
        id: topicUris[index],
        kind: 'topic',
        label: tag.label,
        hue: tag.hue,
        items: topics.get(topicUris[index]) ?? [],
      })),
    ];
  }, [items, topicTags, topicUris, members, t]);

  // Read at drop time: the caller rebuilds `scopes` each render, which would otherwise churn every handler.
  const scopesRef = useRef(scopes);
  scopesRef.current = scopes;

  // A card previews only a conversation's latest messages, and its count can trail a newly arrived one,
  // so a move queries the whole thread at drop time.
  const getMessageIds = useCallback(
    async (item: InboxStackItem): Promise<string[]> => {
      const preview = getPreviewIds(item);
      const scopes = scopesRef.current;
      if (!db || !scopes || !isMessageGroup(item)) {
        return preview;
      }
      const thread = await db
        .query(Query.select(Filter.type(Message.Message, { threadId: item.id })).from(scopes))
        .run();
      return [...new Set([...preview, ...thread.map((message) => message.id)])];
    },
    [db],
  );

  const run = useCallback(
    <A, E>(effect: Effect.Effect<A, E, Database.Service>) => {
      if (db) {
        EffectEx.runPromise(effect.pipe(Effect.provide(Database.layer(db)))).catch((error) => log.catch(error));
      }
    },
    [db],
  );

  const onMove = useCallback(
    (item: InboxStackItem, column: TopicColumn) => {
      const latest = isMessageGroup(item) ? item.messages[0] : item;
      run(
        Effect.gen(function* () {
          const messageIds = yield* Effect.promise(() => getMessageIds(item));
          const topicUri =
            column.kind === 'unsorted'
              ? undefined
              : column.kind === 'topic'
                ? column.id
                : Topics.getUri(
                    yield* Topics.create(mailbox, Topics.makeLabel(latest && getMessageProps(latest).subject)),
                  );
          yield* Topics.assign(mailbox, messageIds, topicUri);
        }),
      );
    },
    [mailbox, run, getMessageIds],
  );

  const onColumnMove = useCallback(
    (columnId: string, index: number) => Topics.move(mailbox, columnId, index),
    [mailbox],
  );

  const onColumnDelete = useCallback((columnId: string) => run(Topics.remove(mailbox, columnId)), [mailbox, run]);

  return { columns, onMove, onColumnMove, onColumnDelete };
};
