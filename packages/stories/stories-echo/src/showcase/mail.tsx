//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo, useState } from 'react';

import * as Components from '@dxos/plugin-inbox/Components';
import { Dnd } from '@dxos/react-ui-dnd';
import { Message } from '@dxos/types';

import { type Company, useShowcase } from './ShowcaseProvider.tsx';

const HOUR = 60 * 60 * 1000;

const USER = { name: 'Robin Vale', email: 'robin@example.com' };

const toActor = (name: string) => ({ name, email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com` });

/** The conversation with a company around their meeting, oldest message first. */
const createThread = ({ id, name, description, meeting, people }: Company): Message.Message[] => {
  const first = toActor(people[0]?.name ?? name);
  const last = toActor(people.at(-1)?.name ?? name);
  const day = meeting.start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return [
    { sender: first, text: `Hi Robin,\n\nA little about ${name}: ${description}\n\nCould we meet on ${day}?` },
    { sender: USER, text: `Hi ${first.name.split(' ')[0]},\n\n${day} works for me. Who else should join?` },
    { sender: last, text: `I will be there. I have sent the agenda for ${day}.\n\n${last.name}` },
  ].map(({ sender, text }, index) =>
    Message.make({
      // The days before the meeting.
      created: new Date(meeting.start.getTime() - (3 - index) * 20 * HOUR).toISOString(),
      sender,
      threadId: id,
      blocks: [{ _tag: 'text', text }],
      properties: { subject: `${name}: meeting on ${day}`, to: [sender === USER ? first : USER] },
    }),
  );
};

/** `InboxStack` from `plugin-inbox`: a conversation with each company, newest first. */
export const InboxView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const groups = useMemo(
    () =>
      companies
        .map((company): Components.MessageGroup => ({ id: company.id, messages: createThread(company).reverse() }))
        .sort((left, right) => right.messages[0].created.localeCompare(left.messages[0].created)),
    [companies],
  );
  const selectedIds = useMemo(() => new Set(selected ? [selected] : []), [selected]);
  const handleAction = useCallback(
    (action: Components.InboxStackAction) => {
      if (action.type === 'select') {
        onSelect(groups.find(({ messages }) => messages.some(({ id }) => id === action.messageId))?.id);
      }
    },
    [groups, onSelect],
  );
  return (
    <Dnd.Root>
      <Components.InboxStack id='showcase-inbox' items={groups} selectedIds={selectedIds} onAction={handleAction} />
    </Dnd.Root>
  );
};

const Conversation = ({ company }: { company: Company }) => {
  const items = useMemo(() => createThread(company), [company]);
  const options = useMemo(() => Atom.make<Components.MessageOptions>({ viewMode: 'markdown' }), []);
  // By position, as the messages are made again, with new ids, whenever a company changes.
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  const expanded = useMemo(
    () => new Set(items.filter((_, index) => !collapsed.has(index)).map(Components.keyOf)),
    [items, collapsed],
  );
  const handleExpandedChange = useCallback(
    (id: string, open: boolean) => {
      const index = items.findIndex((item) => Components.keyOf(item) === id);
      setCollapsed((collapsed) => {
        const next = new Set(collapsed);
        if (open) {
          next.delete(index);
        } else {
          next.add(index);
        }
        return next;
      });
    },
    [items],
  );
  return (
    <Dnd.Root>
      <Components.ConversationStack.Root
        attendableId='showcase-conversation'
        items={items}
        options={options}
        expanded={expanded}
        onExpandedChange={handleExpandedChange}
      >
        <Components.ConversationStack.Content />
      </Components.ConversationStack.Root>
    </Dnd.Root>
  );
};

/** `ConversationStack` from `plugin-inbox`: the messages with the selected company, or with the first one. */
export const ConversationView = () => {
  const { companies, selected } = useShowcase();
  const company = companies.find(({ id }) => id === selected) ?? companies[0];
  return <Conversation key={company.id} company={company} />;
};
