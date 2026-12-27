//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Listbox } from '@dxos/react-ui-list';
import { TaskQuestion } from '@dxos/react-ui-task';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Typography from '@dxos/react-ui/Typography';
import { Message, Task } from '@dxos/types';

import { type CitationScope, DRAFT_STATE, citationLabel, citationsOf, messageOf } from '../desk/index.ts';
import { clientOf } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { useDrafts, useMessages } from './hooks.ts';

const SCOPES: Record<CitationScope, { readonly label: string; readonly icon: string }> = {
  client: { label: "From the client's own space", icon: 'ph--lock-key--regular' },
  general: { label: 'From Knowledge, shared by every client', icon: 'ph--scales--regular' },
};

const isProposed = (draft: Message.Message): boolean => draft.properties?.[DRAFT_STATE] === 'proposed';

/** The email a task came from, read from the space the task is in. */
const SourceMessage = ({ task }: { task: Task.Task }) => {
  const { desk } = useDesk();
  const client = desk.clientOf(task);
  const { space, feed } = client ? desk.client(client) : { space: desk.deskSpace, feed: desk.feed };
  const messages = useMessages(space, feed);
  const message = messages.find(({ id }) => id === messageOf(task));
  return message ? (
    <Layout.Container data-testid='desk.task.message'>
      <Typography.Text tone='muted'>
        {`From ${message.sender.name} <${message.sender.email}>: ${message.properties?.subject}`}
      </Typography.Text>
      <Typography.Text>{Message.extractText(message)}</Typography.Text>
    </Layout.Container>
  ) : null;
};

/** A draft and what it cites: the client's own records and the general rules, apart. */
const DraftView = ({ draft }: { draft: Message.Message }) => {
  const citations = citationsOf(draft);
  const items = citations.map((citation, index) => ({
    value: String(index),
    label: citationLabel(citation),
    description: citation.quote,
    icon: SCOPES[citation.scope].icon,
    scope: citation.scope,
  }));
  return (
    <Layout.Container gap='sm' data-testid={`desk.draft.${draft.properties?.[DRAFT_STATE]}`}>
      <Typography.Text tone='muted'>
        {isProposed(draft) ? "The agent's proposed reply" : 'The reply, as a draft'}
      </Typography.Text>
      <Typography.Text classNames='whitespace-pre-line'>{Message.extractText(draft)}</Typography.Text>
      {items.length > 0 && (
        <Listbox.Root items={items}>
          <Listbox.Content aria-label='Sources'>
            {(['client', 'general'] as const)
              .filter((scope) => items.some((item) => item.scope === scope))
              .map((scope) => (
                <Listbox.ItemGroup key={scope}>
                  <Listbox.ItemGroupLabel>{SCOPES[scope].label}</Listbox.ItemGroupLabel>
                  {items
                    .filter((item) => item.scope === scope)
                    .map(({ value }) => (
                      <Listbox.Item key={value} id={value} data-testid={`desk.citation.${scope}`}>
                        <Listbox.ItemIcon />
                        <Listbox.ItemText />
                        <Listbox.ItemDescription />
                      </Listbox.Item>
                    ))}
                </Listbox.ItemGroup>
              ))}
          </Listbox.Content>
        </Listbox.Root>
      )}
    </Layout.Container>
  );
};

export type TaskDetailProps = {
  task?: Task.Task;
  /** Counts changes to the tasks, so the detail is read again when its own task changes. */
  version: number;
  empty: string;
};

/** One task: the email it came from, why it waits, what the agent wrote, and the operator's means to answer. */
export const TaskDetail = ({ task: selected, version, empty }: TaskDetailProps) => {
  const { desk, answer } = useDesk();
  // A step is part of its task: the email, the drafts and the questions are on the task.
  const task = selected && (Task.getParentTask(selected) ?? selected);
  const drafts = useDrafts(task, version);
  // In the order it happened: the proposal, the operator's answer, the reply.
  const proposed = drafts.filter(isProposed);
  const final = drafts.filter((draft) => !isProposed(draft));
  const threads = useMemo(() => Task.getQuestions(task?.history), [task, version]);
  const client = task && desk.clientOf(task);
  return (
    <Panel.Root data-testid='desk.task'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{task ? `${client ? clientOf(client).name : 'Desk'}: ${task.title}` : 'No task'}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            {task ? (
              <Layout.Container gutter='rail' gap='lg' padBlock>
                <SourceMessage task={task} />
                {proposed.map((draft) => (
                  <DraftView key={draft.id} draft={draft} />
                ))}
                {threads.map((thread) => (
                  <TaskQuestion key={thread.question.id} thread={thread} onAnswer={(text) => answer(task, text)} />
                ))}
                {final.map((draft) => (
                  <DraftView key={draft.id} draft={draft} />
                ))}
              </Layout.Container>
            ) : (
              <Status.Empty icon='ph--cursor-click--regular'>{empty}</Status.Empty>
            )}
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};
