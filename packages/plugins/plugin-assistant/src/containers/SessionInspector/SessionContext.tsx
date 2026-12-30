//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useMemo } from 'react';

import type * as Agent from '@dxos/compute/Agent';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { Obj } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import { type Space } from '@dxos/react-client/echo';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { type Message } from '@dxos/types';

import {
  ChatDetailsSection,
  ContextWindowGraphic,
  DataTable,
  formatContextWindowSummary,
  useContextWindowBreakdown,
} from '#components';
import { getSkillId, useActiveSkills, useContextBinder, useContextObjects, useRequestInfo } from '#hooks';
import { type AssistantSurface } from '#types';

import { type SessionTrajectory } from '../../chat-model/index.ts';
import { AssistantNamespace } from '../../namespace.ts';

/** The panel follows the stored feed only, never the stream of a running agent. */
const NOT_STREAMED = Atom.make<readonly Message.Message[]>([]);

/** Props of {@link SessionContext}. */
export type SessionContextProps = {
  /** The session's space. */
  space: Space;
  /** The session whose context is shown. */
  session: Agent.Session;
  /** The session's feed as read. */
  trajectory: SessionTrajectory;
  /** The thread whose last request is broken down; main when absent. */
  thread?: Trajectory.ThreadId;
};

/** What the model is sent beside the conversation: the bound skills and objects, the tools, and the share of each. */
export const SessionContext = ({ space, session, trajectory, thread }: SessionContextProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  // The binder only follows the feed's bindings here; nothing is bound through it.
  const context = useContextBinder(space, useResolveRef(session.feed));
  const { objects } = useContextObjects({ db: space.db, context });
  const activeSkills = useActiveSkills({ context });
  const skills = useMemo(() => [...activeSkills.values()], [activeSkills]);
  const state = useAtomValue(trajectory.session);
  const chatModel = useMemo(
    (): AssistantSurface.ChatDetailsModel => ({
      trajectory: trajectory.view,
      messages: NOT_STREAMED,
      ...(thread !== undefined ? { threadId: thread } : {}),
    }),
    [trajectory, thread],
  );
  const request = useRequestInfo({ chat: session, context, chatModel });
  const breakdown = useContextWindowBreakdown({ chat: session, objects, skills, chatModel, request });

  return (
    <>
      <ChatDetailsSection title={t('details.context-window.title')} count={formatContextWindowSummary(breakdown)}>
        <ContextWindowGraphic breakdown={breakdown} />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('details.skills.label')} count={skills.length}>
        <DataTable
          testId='assistant.inspector.skills'
          columns={[{ label: t('inspector.name.label') }, { label: t('inspector.id.label') }]}
          rows={skills.map((skill) => ({ id: getSkillId(skill), cells: [skill.name, getSkillId(skill)] }))}
        />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('details.objects.label')} count={objects.length}>
        <DataTable
          testId='assistant.inspector.objects'
          columns={[
            { label: t('inspector.name.label') },
            { label: t('typename.label') },
            { label: t('inspector.uri.label') },
          ]}
          rows={objects.map((object) => ({
            id: object.id,
            cells: [Obj.getLabel(object) ?? '', Obj.getTypename(object) ?? '', Obj.getURI(object)],
          }))}
        />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('inspector.bindings.label')} count={state.skills.length + state.objects.length}>
        <DataTable
          testId='assistant.inspector.bindings'
          columns={[{ label: t('inspector.kind.label') }, { label: t('inspector.uri.label') }]}
          rows={[
            ...state.skills.map((ref) => ({
              id: ref.uri.toString(),
              cells: [t('inspector.bindings.skill.label'), ref.uri.toString()],
            })),
            ...state.objects.map((ref) => ({
              id: ref.uri.toString(),
              cells: [t('inspector.bindings.object.label'), ref.uri.toString()],
            })),
          ]}
        />
      </ChatDetailsSection>
      {request?.tools && (
        <ChatDetailsSection title={t('details.context-window.tools')} count={request.tools.length}>
          <DataTable
            testId='assistant.inspector.tools'
            columns={[{ label: t('inspector.name.label') }, { label: t('inspector.description.label') }]}
            rows={request.tools.map(({ name, description }) => ({ id: name, cells: [name, description ?? ''] }))}
          />
        </ChatDetailsSection>
      )}
    </>
  );
};

SessionContext.displayName = 'SessionContext';
