//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Space } from '@dxos/client/echo';
import { Obj } from '@dxos/echo';
import { Fact } from '@dxos/echo-memory';
import { Support } from '@dxos/pipeline-support';
import { type Message } from '@dxos/types';

import { type ClientKey } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { useFacts, useMessages } from './hooks.ts';
import { ListPanel, type ListRow } from './ListPanel.tsx';

const KINDS: Record<Support.FactKind, { readonly label: string; readonly icon: string }> = {
  statement: { label: 'Stated', icon: 'ph--quotes--regular' },
  question: { label: 'Asked', icon: 'ph--question--regular' },
  request: { label: 'Requested', icon: 'ph--hand-pointing--regular' },
};

/** The facts recorded for one client, newest first, each with the message it was read from. */
export const ClientFacts = ({ client }: { client: ClientKey }) => {
  const { desk } = useDesk();
  const { space, feed } = desk.client(client);
  const facts = useFacts(space);
  const messages = useMessages(space, feed);
  const rows = useMemo<ListRow[]>(() => {
    const sources = new Map<string, Message.Message>(messages.map((message) => [Obj.getURI(message), message]));
    return [...facts]
      .sort((first, second) => second.recordedAt.localeCompare(first.recordedAt) || first.id.localeCompare(second.id))
      .map((fact) => {
        const kind = KINDS[Support.kindOf(fact)];
        const source = sources.get(fact.attribution.source);
        const subject = source ? `“${source.properties?.subject}”` : 'a message that has not arrived';
        return {
          id: fact.id,
          label: fact.assertion.quote ?? Fact.factText(fact),
          description: `${kind.label} by ${fact.attribution.agentLabel ?? 'unknown'} in ${subject}`,
          icon: kind.icon,
        };
      });
  }, [facts, messages]);
  return (
    <ListPanel
      title='Facts'
      rows={rows}
      empty={{ icon: 'ph--quotes--regular', label: 'No facts yet.' }}
      testId={`desk.facts.${client}`}
    />
  );
};

/** Facts about the rules, in the order of their sources. */
const RuleFacts = ({ space, title, testId }: { space: Space; title: string; testId: string }) => {
  const facts = useFacts(space);
  const rows = useMemo<ListRow[]>(
    () =>
      [...facts]
        .sort((first, second) =>
          (first.attribution.agentLabel ?? '').localeCompare(second.attribution.agentLabel ?? ''),
        )
        .map((fact) => ({
          id: fact.id,
          label: fact.assertion.quote ?? Fact.factText(fact),
          description: fact.attribution.agentLabel,
          icon: 'ph--scales--regular',
        })),
    [facts],
  );
  return (
    <ListPanel
      title={title}
      rows={rows}
      empty={{ icon: 'ph--quotes--regular', label: 'No facts yet.' }}
      testId={testId}
    />
  );
};

/** The general facts, which every client's agent may read and only the operator may write. */
export const KnowledgeFacts = () => (
  <RuleFacts space={useDesk().desk.knowledgeSpace} title='General facts' testId='desk.knowledge' />
);

/** The full guidance, which of all the agents only the Rules analyst may read. */
export const RulebookFacts = () => (
  <RuleFacts space={useDesk().desk.rulebookSpace} title='Rulebook' testId='desk.rulebook' />
);
