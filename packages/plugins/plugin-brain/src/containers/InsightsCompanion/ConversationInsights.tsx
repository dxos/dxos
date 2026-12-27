//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Routine from '@dxos/compute/Routine';
import { generateName } from '@dxos/display-name';
import { Filter, Obj, Ref } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { useObject, useQuery } from '@dxos/echo-react';
import { useMembers } from '@dxos/halo-react';
import { type SpaceId } from '@dxos/keys';
import { Profile } from '@dxos/pipeline-conversation';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Selection, useViewStateActions } from '@dxos/react-ui-attention';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { Message } from '@dxos/types';

import { BrainOperation } from '#types';

import * as ConversationRoutine from '../../ConversationRoutine.ts';
import { type ConversationScope, useConversationFacts } from '../../hooks/use-conversation.ts';
import { BrainNamespace } from '../../namespace.ts';
import { InsightsPanel } from './InsightsPanel.tsx';
import { ReadingSwitch } from './ReadingSwitch.tsx';

export type ConversationInsightsProps = {
  spaceId: SpaceId;
  conversation: ConversationScope;
  /** The app-graph node of the chat or email, whose view a picked fact scrolls. */
  attendableId?: string;
};

/** The names in one conversation and the facts read from it, newest message first, with the switch that starts and stops reading it. */
export const ConversationInsights = ({ spaceId, conversation, attendableId }: ConversationInsightsProps) => {
  const { t, dtLocale } = UiHooks.useTranslation(BrainNamespace.key);
  const { owner } = conversation;
  const db = Obj.getDatabase(owner);
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const { invokePromise } = Hooks.useOperationInvoker();

  const { facts, messages } = useConversationFacts(conversation);
  const members = useMembers(db?.spaceId);
  const factBySource = useMemo(
    () => new Map<string, Fact.Fact>(facts.map((fact) => [fact.attribution.source, fact])),
    [facts],
  );
  const sourceLabel = useCallback(
    (source: string) => {
      const message = messages.get(source);
      const fact = factBySource.get(source);
      // As the chat names them: a member who set no name has one generated from their key.
      const member = members.find(({ did }) => did && did === (message?.sender.identityDid ?? fact?.attribution.agent));
      const sender =
        (member && (member.displayName || (member.identityKey && generateName(member.identityKey)))) ??
        message?.sender.name ??
        message?.sender.email;
      const created = message?.created ?? fact?.attribution.generatedAtTime;
      const time =
        created && new Date(created).toLocaleString(dtLocale?.code, { dateStyle: 'medium', timeStyle: 'short' });
      return [sender, time].filter(Boolean).join(' · ');
    },
    [messages, factBySource, members, dtLocale],
  );

  const { set: select } = useViewStateActions(Selection.aspect, attendableId);
  const handleSelect = useCallback(
    ({ attribution }: Fact.Fact) => {
      const message = messages.get(attribution.source);
      if (message) {
        select({ mode: 'single', id: message.id });
      }
    },
    [messages, select],
  );

  const routines = useQuery(db, Filter.foreignKeys(Routine.Routine, [ConversationRoutine.routineKey(owner)]));
  const routine = [...routines].sort((left, right) => left.id.localeCompare(right.id)).at(0);
  const [trigger] = useObject(routine?.triggers[0]);
  const enabled = trigger?.enabled ?? false;
  const [error, setError] = useState<string>();
  const handleToggle = useCallback(async () => {
    const { error } = await invokePromise(
      BrainOperation.SetConversationAnalysis,
      {
        subject: Ref.make(owner),
        enabled: !enabled,
        // Without EDGE nothing else could run it.
        remote: Boolean(client.config.values.runtime?.services?.edge?.url),
      },
      { spaceId: db?.spaceId },
    );
    setError(error?.message);
  }, [invokePromise, owner, enabled, client, db]);

  const text = useMemo(() => [...messages.values()].map(Message.extractText).join('\n'), [messages]);
  const isEmail = Mailbox.instanceOf(owner);
  const subject = useMemo(
    () => ({
      uri: conversation.uri,
      run: Profile.uriOf(owner),
      label: t(isEmail ? 'insights-scope-email.label' : 'insights-scope-chat.label'),
      text,
      facts,
    }),
    [conversation.uri, owner, isEmail, text, facts, t],
  );

  return (
    <InsightsPanel spaceId={spaceId} subject={subject} sourceLabel={sourceLabel} onSelect={handleSelect}>
      <ReadingSwitch
        title={t(enabled ? 'extract-on.title' : isEmail ? 'extract-mailbox.title' : 'extract-chat.title')}
        message={t(enabled ? 'extract-on.message' : 'extract-off.message')}
        error={error && t('extract-failed.message', { error })}
        enabled={enabled}
        onToggle={handleToggle}
      />
    </InsightsPanel>
  );
};

ConversationInsights.displayName = 'ConversationInsights';
