//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import React, { type PropsWithChildren, useCallback, useMemo, useState } from 'react';

import * as Components from '@dxos/plugin-inbox/Components';
import { Dnd } from '@dxos/react-ui-dnd';
import { TaskQuestion } from '@dxos/react-ui-task';
import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Message, Task } from '@dxos/types';

import {
  CITATION_SCOPES,
  type CitationScope,
  DRAFT_STATE,
  REASON_LABELS,
  REQUEST_KEY,
  citationLabel,
  citationsOf,
  keyOf,
  messageOf,
  reasonOf,
} from '../desk/index.ts';
import { ANALYST, type ClientKey, OPERATOR, clientOf } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { useDrafts, useMessages, useTasks } from './hooks.ts';

const SCOPES: Record<CitationScope, { readonly label: string; readonly icon: string }> = {
  client: { label: "From the client's own space", icon: 'ph--lock-key--regular' },
  general: { label: 'From Knowledge, shared by every client', icon: 'ph--scales--regular' },
  rulebook: { label: 'From the Rulebook, by the Rules analyst', icon: ANALYST.icon },
};

const isProposed = (draft: Message.Message): boolean => draft.properties?.[DRAFT_STATE] === 'proposed';

/**
 * A message as the conversation shows it: in memory only, so the view's reply and compose actions, which this demo has
 * no mail provider for, write nothing to a client's space.
 */
const toView = (message: Message.Message, subject?: string): Message.Message =>
  Message.make({
    created: message.created,
    sender: { role: message.sender.role, name: message.sender.name, email: message.sender.email },
    blocks: [{ _tag: 'text', text: Message.extractText(message) }],
    properties: { subject, ...(message.properties?.to ? { to: message.properties.to } : {}) },
  });

/** The email a task came from, then what its agent wrote, as `plugin-inbox` shows a conversation. */
const Conversation = ({
  task,
  drafts,
  children,
}: PropsWithChildren<{ task: Task.Task; drafts: readonly Message.Message[] }>) => {
  const { desk } = useDesk();
  const client = desk.clientOf(task);
  const { space, feed } = client ? desk.client(client) : { space: desk.deskSpace, feed: desk.feed };
  const message = useMessages(space, feed).find(({ id }) => id === messageOf(task));
  const items = useMemo(
    () => [
      ...(message ? [toView(message, message.properties?.subject)] : []),
      ...drafts.map((draft) =>
        toView(draft, `${isProposed(draft) ? 'Proposed' : 'Draft'}: ${draft.properties?.subject}`),
      ),
    ],
    [message, drafts],
  );
  const options = useMemo(() => Atom.make<Components.MessageOptions>({ viewMode: 'markdown' }), []);
  // By position, because the views get new ids whenever a draft is added.
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  const expanded = useMemo(
    () => new Set(items.filter((_, index) => !collapsed.has(index)).map(Components.keyOf)),
    [items, collapsed],
  );
  const handleExpandedChange = useCallback(
    (id: string, open: boolean) => {
      const changed = items.findIndex((item) => Components.keyOf(item) === id);
      setCollapsed((collapsed) => new Set([...collapsed, changed].filter((index) => !open || index !== changed)));
    },
    [items],
  );
  return (
    <Dnd.Root>
      <Components.ConversationStack.Root
        attendableId='desk-conversation'
        items={items}
        options={options}
        expanded={expanded}
        onExpandedChange={handleExpandedChange}
      >
        <Components.ConversationStack.Content testId='desk.task.conversation'>
          {children}
        </Components.ConversationStack.Content>
      </Components.ConversationStack.Root>
    </Dnd.Root>
  );
};

/** The frame of the conversation's own tiles, so the cards after them read as one column with them. */
const TILE = { grid: true, border: false, classNames: 'dx-attention-surface overflow-hidden rounded-md' };

/** A row of two lines: what it is, and what it says. */
const DetailRow = ({ icon, label, text, testId }: { icon: string; label: string; text: string; testId?: string }) => (
  <Card.Row icon={icon} align='start' data-testid={testId}>
    <Layout.Flex column>
      <Card.Text lines={3}>{label}</Card.Text>
      <Card.Text variant='muted' lines={6}>
        {text}
      </Card.Text>
    </Layout.Flex>
  </Card.Row>
);

/** What the agent asked the Rules analyst for a task, and what came back, read from the space the two agents share. */
const Delegated = ({ task, client }: { task: Task.Task; client: ClientKey }) => {
  const { desk } = useDesk();
  const { space, requests } = desk.client(client);
  const { tasks } = useTasks(useMemo(() => [space, requests], [space, requests]));
  const asked = tasks
    .filter((step) => Task.getParentTask(step)?.id === task.id)
    .map((step) => keyOf(step, REQUEST_KEY))
    .filter((id) => id !== undefined);
  return tasks
    .filter(({ id }) => asked.includes(id))
    .map((request) => (
      <Card.Section key={request.id} title={`Asked the ${ANALYST.name}`} data-testid='desk.task.request'>
        <DetailRow icon={ANALYST.icon} label={request.title} text={request.description ?? 'Waiting for an answer.'} />
      </Card.Section>
    ));
};

/** Who holds the task, why it waited, whom it was put to, and what the newest draft cites by kind of knowledge. */
const Details = ({ task, client, draft }: { task: Task.Task; client?: ClientKey; draft?: Message.Message }) => {
  const reason = reasonOf(task);
  const citations = draft ? citationsOf(draft) : [];
  return (
    <Card.Root {...TILE} data-testid='desk.task.details'>
      <Card.Header>
        <Card.Title>Details</Card.Title>
      </Card.Header>
      <Card.Body>
        <DetailRow icon='ph--robot--regular' label='Handled by' text={task.delegate?.name ?? OPERATOR} />
        {reason && <DetailRow icon='ph--hand-palm--regular' label='Sent to a person' text={REASON_LABELS[reason]} />}
        {client && <Delegated task={task} client={client} />}
        {CITATION_SCOPES.map((scope) => ({ scope, cited: citations.filter((citation) => citation.scope === scope) }))
          .filter(({ cited }) => cited.length > 0)
          .map(({ scope, cited }) => (
            <Card.Section key={scope} title={SCOPES[scope].label}>
              {cited.map((citation) => (
                <DetailRow
                  key={`${citation.source}:${citationLabel(citation)}`}
                  icon={SCOPES[scope].icon}
                  label={citationLabel(citation)}
                  text={citation.quote}
                  testId={`desk.citation.${scope}`}
                />
              ))}
            </Card.Section>
          ))}
      </Card.Body>
    </Card.Root>
  );
};

export type TaskDetailProps = {
  task?: Task.Task;
  /** Counts changes to the tasks, so the detail is read again when its own task changes. */
  version: number;
};

/** One task: the conversation it came from and led to, then what is needed of the operator and what the agent relied on. */
export const TaskDetail = ({ task: selected, version }: TaskDetailProps) => {
  const { desk, answer } = useDesk();
  // A step is part of its task: the email, the drafts and the questions are on the task.
  const task = selected && (Task.getParentTask(selected) ?? selected);
  const drafts = useDrafts(task, version);
  const threads = useMemo(() => Task.getQuestions(task?.history), [task, version]);
  const client = task && desk.clientOf(task);
  return (
    <Panel.Root data-testid='desk.task'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{task ? `${client ? clientOf(client).name : 'Desk'}: ${task.title}` : 'No task'}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        {task ? (
          <Conversation key={task.id} task={task} drafts={drafts}>
            {threads.map((thread) => (
              <Card.Root key={thread.question.id} {...TILE} data-testid='desk.task.question'>
                <Card.Body>
                  <TaskQuestion
                    // On the card's own rails, so its icon and text line up with the other cards'.
                    classNames='col-span-full grid-cols-subgrid gap-x-[inherit]'
                    thread={thread}
                    onAnswer={(text) => answer(task, text)}
                  />
                </Card.Body>
              </Card.Root>
            ))}
            <Details task={task} client={client} draft={drafts.at(-1)} />
          </Conversation>
        ) : (
          <Status.Empty icon='ph--cursor-click--regular'>No task selected.</Status.Empty>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};
