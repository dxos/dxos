//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import React, { useMemo } from 'react';

import * as Process from '@dxos/compute/Process';
import type * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation } from '@dxos/echo';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { AssistantNamespace } from '../../namespace.ts';
import { ChatDetailsSection } from '../ChatDetails/ChatDetails.tsx';
import { DataTable, Facts } from './DataTable.tsx';

/** Props of {@link SessionState}. */
export type SessionStateProps = {
  /** The state the agent works from, folded from the whole session. */
  state: Reducer.SessionState;
  /** The session's events, which hold the text of what is queued. */
  events: readonly Trajectory.Event[];
  /** The processes working for the session on this device. */
  processes: readonly Process.Process[];
};

/** What the agent decides its next step from, and the processes that run it. */
export const SessionState = ({ state, events, processes }: SessionStateProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const queued = useMemo(() => {
    const ids = new Set<string>(state.queue);
    return new Map(events.flatMap((event) => (ids.has(event.id) ? [[event.id, messageText(event)] as const] : [])));
  }, [events, state.queue]);

  return (
    <>
      <Facts
        testId='assistant.inspector.state'
        facts={[
          { label: t('inspector.state.model.label'), value: state.model },
          { label: t('inspector.state.self-wakes.label'), value: state.selfWakes },
          { label: t('inspector.state.rejected.label'), value: state.rejected.length },
        ]}
      />
      <ChatDetailsSection title={t('inspector.state.processes.label')} count={processes.length}>
        <DataTable
          testId='assistant.inspector.processes'
          columns={[
            { label: t('inspector.id.label') },
            { label: t('inspector.state.process-key.label') },
            { label: t('inspector.status.label') },
            { label: t('inspector.created.label') },
            { label: t('inspector.thread.label') },
            { label: t('inspector.state.error.label') },
          ]}
          rows={processes.map((process) => ({
            id: process.pid,
            cells: [
              process.pid,
              process.key,
              process.state,
              new Date(process.startedAt).toISOString(),
              processThread(process) ?? '',
              process.error?.message ?? '',
            ],
          }))}
        />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('inspector.state.queue.label')} count={state.queue.length}>
        <DataTable
          testId='assistant.inspector.queue'
          columns={[{ label: t('inspector.id.label') }, { label: t('inspector.state.text.label') }]}
          rows={state.queue.map((id) => ({ id, cells: [id, queued.get(id) ?? ''] }))}
        />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('inspector.state.turns.label')} count={state.turns.length}>
        <DataTable
          columns={[{ label: t('inspector.id.label') }]}
          rows={state.turns.map((id) => ({ id, cells: [id] }))}
        />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('inspector.state.alarms.label')} count={state.alarms.length}>
        <DataTable
          columns={[
            { label: t('inspector.id.label') },
            { label: t('inspector.state.wake-at.label') },
            { label: t('inspector.state.text.label') },
          ]}
          rows={state.alarms.map(({ id, wakeAt, message }) => ({
            id,
            cells: [id, new Date(wakeAt).toISOString(), message ?? ''],
          }))}
        />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('inspector.state.background.label')} count={state.background.length}>
        <DataTable
          columns={[{ label: t('inspector.state.tool-call.label') }, { label: t('inspector.state.process.label') }]}
          rows={state.background.map(({ toolCallId, pid }) => ({ id: toolCallId, cells: [toolCallId, pid ?? ''] }))}
        />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('inspector.state.threads.label')} count={state.threads.length}>
        <DataTable
          columns={[
            { label: t('inspector.id.label') },
            { label: t('inspector.kind.label') },
            { label: t('inspector.status.label') },
          ]}
          rows={state.threads.map(({ id, mode, status }) => ({ id, cells: [id, mode, status] }))}
        />
      </ChatDetailsSection>
    </>
  );
};

SessionState.displayName = 'SessionState';

const processThread = (process: Process.Process): string | undefined =>
  Option.getOrUndefined(Annotation.getDictionary(process.params.annotations, Process.ThreadAnnotation));

const messageText = (event: Trajectory.Event): string =>
  Trajectory.is(event, 'message')
    ? event.payload.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : [])).join('\n')
    : '';
