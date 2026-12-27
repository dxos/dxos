//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Message } from '@dxos/types';

import { NOT_A_CLIENT } from '../desk/index.ts';
import { type ClientFixture, CLIENTS } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { DeskToolbar } from './DeskToolbar.tsx';
import { useFacts, useMessages, useTasks } from './hooks.ts';
import { ListPanel, type ListRow } from './ListPanel.tsx';
import { STAGES, copyOf, stageOf, tasksOfMessage } from './stages.ts';

/** Where the client's copy of each Desk message stands, by the Desk message's id. */
const useDelivered = (
  { key, name }: ClientFixture,
  messages: readonly Message.Message[],
): ReadonlyMap<string, ListRow> => {
  const { desk } = useDesk();
  const { space, feed } = desk.client(key);
  const delivered = useMessages(space, feed);
  const facts = useFacts(space);
  const { tasks, version } = useTasks(useMemo(() => [space], [space]));
  return useMemo(
    () =>
      new Map(
        messages.flatMap((message) => {
          const copy = copyOf(message, delivered);
          const stage = copy && STAGES[stageOf(copy, facts, tasks)];
          return stage
            ? [[message.id, { ...rowOf(message), description: `${name} · ${stage.label}`, icon: stage.icon }] as const]
            : [];
        }),
      ),
    [messages, delivered, facts, tasks, version, name],
  );
};

const rowOf = (message: Message.Message): ListRow => ({
  id: message.id,
  label: `${message.sender.name ?? message.sender.email}: ${message.properties?.subject ?? ''}`,
  icon: 'ph--envelope-simple--regular',
});

/** The Desk mailbox, newest first: each email, the client it was routed to and how far that client's agent has come. */
export const Inbox = () => {
  const { desk } = useDesk();
  const messages = useMessages(desk.deskSpace, desk.feed);
  const { tasks, version } = useTasks(useMemo(() => [desk.deskSpace], [desk]));
  const [northbank, tallypay, fernlend] = CLIENTS;
  const delivered = [
    useDelivered(northbank, messages),
    useDelivered(tallypay, messages),
    useDelivered(fernlend, messages),
  ];
  const rows = useMemo<ListRow[]>(
    () =>
      messages.map((message) => {
        const row = delivered.map((rows) => rows.get(message.id)).find((row) => row !== undefined);
        if (row) {
          return row;
        }
        const [task] = tasksOfMessage(message, tasks);
        const answer = task?.history?.find((entry) => entry.event === 'answer')?.answer;
        return {
          ...rowOf(message),
          description:
            answer === NOT_A_CLIENT
              ? 'No client · Set aside'
              : task && !answer
                ? 'No client · Waiting for the operator'
                : 'Being delivered',
          icon: task && !answer ? STAGES.waiting.icon : 'ph--envelope-simple--regular',
        };
      }),
    [messages, tasks, version, ...delivered],
  );
  return (
    <ListPanel
      title='Desk inbox'
      rows={rows}
      empty='No mail yet. Send the next message, or start the generators.'
      testId='desk.inbox'
      header={<DeskToolbar title={rows.length > 0 ? `Desk inbox (${rows.length})` : 'Desk inbox'} />}
    />
  );
};
