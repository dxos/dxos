//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo } from 'react';

import { Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as Components from '@dxos/plugin-inbox/Components';
import { Dnd } from '@dxos/react-ui-dnd';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import { type Message } from '@dxos/types';

import { NOT_A_CLIENT, Route } from '../desk/index.ts';
import { type ClientKey, CLIENTS } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { DeskToolbar } from './DeskToolbar.tsx';
import { useFacts, useMessages, useTasks } from './hooks.ts';
import { STAGES, copyOf, stageOf, tasksOfMessage } from './stages.ts';

/** Where the client's copy of each Desk message stands, by the Desk message's id. */
const useDelivered = (
  key: ClientKey,
  messages: readonly Message.Message[],
): ReadonlyMap<string, Components.InboxStackStatus> => {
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
          return copy ? [[message.id, STAGES[stageOf(copy, facts, tasks)]] as const] : [];
        }),
      ),
    [messages, delivered, facts, tasks, version],
  );
};

/** How far each Desk message has come: with its client's agent, or with the operator when no client owns it. */
const useStatuses = (messages: readonly Message.Message[]): ReadonlyMap<string, Components.InboxStackStatus> => {
  const { desk } = useDesk();
  const { tasks, version } = useTasks(useMemo(() => [desk.deskSpace], [desk]));
  const [northbank, tallypay, fernlend] = CLIENTS;
  const delivered = [
    useDelivered(northbank.key, messages),
    useDelivered(tallypay.key, messages),
    useDelivered(fernlend.key, messages),
  ];
  return useMemo(
    () =>
      new Map(
        messages.map((message) => {
          const status = delivered.map((statuses) => statuses.get(message.id)).find((status) => status !== undefined);
          const [task] = tasksOfMessage(message, tasks);
          const answer = task?.history?.find((entry) => entry.event === 'answer')?.answer;
          return [
            message.id,
            status ??
              (answer === NOT_A_CLIENT
                ? { label: 'No client, set aside', icon: 'ph--archive--regular' }
                : task && !answer
                  ? { label: 'No client, waiting for the operator', icon: STAGES.waiting.icon }
                  : { label: 'Being delivered', icon: 'ph--envelope-simple--regular' }),
          ] as const;
        }),
      ),
    [messages, tasks, version, ...delivered],
  );
};

export type InboxProps = {
  /** The selected message, for a host that shows what came of it. */
  selected?: string;
  onSelect?: (id: string | undefined) => void;
};

/** The Desk mailbox, newest first: each email with the client it was routed to and how far the work on it has come. */
export const Inbox = ({ selected, onSelect }: InboxProps) => {
  const { desk } = useDesk();
  const messages = useMessages(desk.deskSpace, desk.feed);
  const routes = useQuery(desk.deskSpace.db, Filter.type(Route));
  const statuses = useStatuses(messages);
  const tagsAtom = useMemo(
    () =>
      Atom.family((id: string) => {
        const client = CLIENTS.find(({ key }) => routes.some((route) => route.message === id && route.client === key));
        return Atom.make(client ? [{ id: client.key, label: client.name, hue: client.hue }] : []);
      }),
    [routes],
  );
  const statusAtom = useMemo(() => Atom.family((id: string) => Atom.make(statuses.get(id))), [statuses]);
  const items = useMemo(() => [...messages], [messages]);
  const selectedIds = useMemo(() => new Set(selected ? [selected] : []), [selected]);
  const handleAction = useCallback(
    (action: Components.InboxStackAction) => {
      if (action.type === 'select') {
        onSelect?.(action.messageId);
      }
    },
    [onSelect],
  );
  return (
    <Panel.Root>
      <Panel.Header>
        <DeskToolbar title={messages.length > 0 ? `Inbox (${messages.length})` : 'Inbox'} />
      </Panel.Header>
      <Panel.Body>
        {messages.length === 0 ? (
          <Status.Empty>No mail yet. Send the next message, or start the generators.</Status.Empty>
        ) : (
          <Dnd.Root>
            <Components.InboxStack
              id='desk-inbox'
              items={items}
              tagsAtom={tagsAtom}
              statusAtom={statusAtom}
              currentId={selected}
              selectedIds={selectedIds}
              onAction={handleAction}
            />
          </Dnd.Root>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};
