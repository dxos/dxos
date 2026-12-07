//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo, useState } from 'react';

import { Obj } from '@dxos/echo';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { withAttention } from '@dxos/react-ui-attention/testing';
import { withMosaic } from '@dxos/react-ui-mosaic/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { type Message } from '@dxos/types';

import { Builder } from '#testing';
import { translations } from '#translations';
import { Topics } from '#types';

import { getMessageProps } from '../../util/index.ts';
import { type InboxStackItem, type MessageGroup, isMessageGroup } from '../InboxStack/index.ts';
import { TopicBoard, type TopicBoardProps, type TopicColumn, UNSORTED_COLUMN_ID } from './TopicBoard.tsx';

type Topic = { id: string; label: string; hue: string };

const HUES = ['blue', 'green', 'amber', 'purple'];

/** The topic that holds the story's documents. */
const DOCUMENTS_TOPIC: Topic = { id: 'topic-documents', label: 'Documents', hue: 'indigo' };

const DOCUMENTS = [
  {
    name: 'Launch plan',
    content:
      '# Launch plan\n\nShip the beta to the waitlist in two waves.\n\n- Wave one: design partners\n- Wave two: everyone else on the list',
  },
  {
    name: 'Meeting notes',
    content:
      '# Weekly sync\n\nAgreed to freeze the schema before the migration lands, and to move the review to Thursday.',
  },
  {
    name: 'Pricing questions',
    content: 'Do seats count viewers? Should the team plan include the assistant, or is it an add-on?',
  },
  { name: 'Untitled draft', content: '' },
  {
    name: 'Research summary',
    content:
      '## Findings\n\n1. Most users sort mail by project, not by sender.\n2. Threads that span projects are rare but painful.\n3. Nobody uses more than six topics at once.',
  },
];

/** A copy of `set` with `id` toggled, or set to `member` when given. */
const toggleMember = (set: ReadonlySet<string>, id: string, member = !set.has(id)): ReadonlySet<string> => {
  const next = new Set(set);
  if (member) {
    next.add(id);
  } else {
    next.delete(id);
  }
  return next;
};

/** Conversations from generated messages, newest first, as the mailbox's conversation query returns them. */
const makeConversations = (count: number): MessageGroup[] => {
  const { messages } = new Builder().createMessages(count).build();
  const groups = new Map<string, Message.Message[]>();
  for (const message of messages) {
    const key = message.threadId ?? message.id;
    groups.set(key, [...(groups.get(key) ?? []), message]);
  }
  return Array.from(groups, ([id, group]) => ({
    id,
    messages: group.sort((a, b) => b.created.localeCompare(a.created)),
  })).sort((a, b) => b.messages[0].created.localeCompare(a.messages[0].created));
};

/** The board over in-memory topics: a conversation's topic is a map entry rather than a tag. */
const DefaultStory = ({
  count = 30,
  topics: initialTopics = 2,
  documents: withDocuments = false,
}: {
  count?: number;
  topics?: number;
  /** Adds a topic whose cards are markdown documents. */
  documents?: boolean;
}) => {
  const [items] = useState(() => makeConversations(count));
  const [documents] = useState(() => (withDocuments ? DOCUMENTS.map((props) => Markdown.make(props)) : []));
  const [topics, setTopics] = useState<Topic[]>(() => [
    ...Array.from({ length: initialTopics }, (_, index) => ({
      id: `topic-${index}`,
      label: `Topic ${index + 1}`,
      hue: HUES[index % HUES.length],
    })),
    ...(withDocuments ? [DOCUMENTS_TOPIC] : []),
  ]);
  const [assigned, setAssigned] = useState<Record<string, string>>(() =>
    Object.fromEntries([
      ...items
        .slice(0, initialTopics * 2)
        .map((item, index) => [item.id, `topic-${index % Math.max(initialTopics, 1)}`]),
      ...documents.map((document) => [document.id, DOCUMENTS_TOPIC.id]),
    ]),
  );

  // Every third conversation is unread, so both read states show; opening a card marks it read.
  const [unread, setUnread] = useState<ReadonlySet<string>>(
    () => new Set(items.filter((_, index) => index % 3 === 0).map((item) => item.messages[0].id)),
  );
  const unreadAtom = useMemo(() => Atom.family((messageId: string) => Atom.make(unread.has(messageId))), [unread]);
  const [starred, setStarred] = useState<ReadonlySet<string>>(() => new Set());
  const starredAtom = useMemo(() => Atom.family((messageId: string) => Atom.make(starred.has(messageId))), [starred]);
  const handleAction = useCallback<NonNullable<TopicBoardProps['onAction']>>((action) => {
    switch (action.type) {
      case 'current':
        setUnread((unread) => toggleMember(unread, action.messageId, false));
        break;
      case 'toggle-read':
        setUnread((unread) => toggleMember(unread, action.messageId));
        break;
      case 'star':
        setStarred((starred) => toggleMember(starred, action.messageId));
        break;
    }
  }, []);

  const columns = useMemo<TopicColumn[]>(
    () => [
      {
        id: UNSORTED_COLUMN_ID,
        kind: 'unsorted',
        label: 'Unsorted',
        items: items.filter((item) => !topics.some((topic) => topic.id === assigned[item.id])),
        documents: documents.filter((document) => !topics.some((topic) => topic.id === assigned[document.id])),
      },
      ...topics.map((topic): TopicColumn => ({
        ...topic,
        kind: 'topic',
        items: items.filter((item) => assigned[item.id] === topic.id),
        documents: documents.filter((document) => assigned[document.id] === topic.id),
      })),
    ],
    [items, documents, topics, assigned],
  );

  /** Files a card under the column's topic; the new column first creates a topic named by `getLabel`. */
  const assign = useCallback((cardId: string, column: TopicColumn, getLabel: () => string | undefined) => {
    if (column.kind === 'new') {
      const id = `topic-${Date.now()}`;
      setTopics((topics) => [...topics, { id, label: Topics.makeLabel(getLabel()), hue: HUES[topics.length % 4] }]);
      setAssigned((assigned) => ({ ...assigned, [cardId]: id }));
    } else {
      setAssigned((assigned) => ({ ...assigned, [cardId]: column.id }));
    }
  }, []);

  const handleMove = useCallback(
    (item: InboxStackItem, column: TopicColumn) =>
      assign(item.id, column, () => {
        const latest = isMessageGroup(item) ? item.messages[0] : item;
        return latest && getMessageProps(latest).subject;
      }),
    [assign],
  );

  const handleDocumentMove = useCallback(
    (document: Markdown.Document, column: TopicColumn) => assign(document.id, column, () => document.name),
    [assign],
  );

  const handleDocumentChange = useCallback((document: Markdown.Document, content: string) => {
    const text = document.content.target;
    if (text) {
      Obj.update(text, (text) => {
        text.content = content;
      });
    }
  }, []);

  const handleColumnMove = useCallback((columnId: string, index: number) => {
    setTopics((topics) => {
      const topic = topics.find((topic) => topic.id === columnId);
      if (!topic) {
        return topics;
      }
      const rest = topics.filter((topic) => topic.id !== columnId);
      const at = Math.min(Math.max(index, 0), rest.length);
      return [...rest.slice(0, at), topic, ...rest.slice(at)];
    });
  }, []);

  const handleColumnDelete = useCallback(
    (columnId: string) => setTopics((topics) => topics.filter((topic) => topic.id !== columnId)),
    [],
  );

  return (
    <TopicBoard
      id='story'
      columns={columns}
      unreadAtom={unreadAtom}
      starredAtom={starredAtom}
      onAction={handleAction}
      onMove={handleMove}
      onDocumentMove={handleDocumentMove}
      onDocumentChange={handleDocumentChange}
      onColumnMove={handleColumnMove}
      onColumnDelete={handleColumnDelete}
    />
  );
};

const meta = {
  title: 'plugins/plugin-inbox/components/TopicBoard',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' }), withAttention(), withMosaic()],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    count: 30,
    topics: 2,
  },
};

export const WithDocuments: Story = {
  args: {
    count: 30,
    topics: 2,
    documents: true,
  },
};

export const NoTopics: Story = {
  args: {
    count: 20,
    topics: 0,
  },
};
