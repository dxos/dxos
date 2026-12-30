//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as Agent from '@dxos/compute/Agent';
import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { JsonHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { ChatDetailsSection, Facts } from '#components';

import { AssistantNamespace } from '../../namespace.ts';
import { InspectionTabs } from './InspectionTabs.tsx';

/** Props of {@link AgentInspection}. */
export type AgentInspectionProps = {
  /** The selected agent. */
  agent: Agent.Agent;
  /** The space's sessions, among which the agent's own are counted. */
  sessions: readonly Agent.Session[];
};

/** What an agent is, and the object it is stored as. */
export const AgentInspection = ({ agent, sessions }: AgentInspectionProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const [snapshot] = useObject(agent);
  return (
    <InspectionTabs
      tabs={[
        {
          id: 'details',
          render: () => (
            <>
              <Facts
                testId='assistant.inspector.details'
                facts={[
                  { label: t('inspector.id.label'), value: agent.id },
                  { label: t('inspector.uri.label'), value: Obj.getURI(agent) },
                  { label: t('inspector.name.label'), value: snapshot.name },
                  { label: t('inspector.did.label'), value: snapshot.did },
                  {
                    label: t('inspector.enabled.label'),
                    value: snapshot.enabled === undefined ? undefined : String(snapshot.enabled),
                  },
                  { label: t('inspector.instructions.label'), value: snapshot.instructions.uri },
                  {
                    label: t('inspector.sessions.label'),
                    value: sessions.filter((session) => Obj.getParent(session)?.id === agent.id).length,
                  },
                ]}
              />
              <ChatDetailsSection title={t('inspector.object.label')}>
                <JsonHighlighter data={Obj.toJSON(snapshot)} classNames='text-xs' />
              </ChatDetailsSection>
            </>
          ),
        },
      ]}
    />
  );
};

AgentInspection.displayName = 'AgentInspection';
