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
  return <ListPanel title='Facts' rows={rows} empty='No facts yet.' testId={`desk.facts.${client}`} />;
};

/** The general facts, which every agent may read and only the operator may write. */
export const KnowledgeFacts = () => {
  const { desk } = useDesk();
  const space: Space = desk.knowledgeSpace;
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
  return <ListPanel title='General facts' rows={rows} empty='No general facts.' testId='desk.knowledge' />;
};
