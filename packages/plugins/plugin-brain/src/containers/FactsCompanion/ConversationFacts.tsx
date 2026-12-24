//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Routine from '@dxos/compute/Routine';
import { generateName } from '@dxos/display-name';
import { Filter, Obj, Ref } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { useObject, useQuery } from '@dxos/echo-react';
import { useMembers } from '@dxos/halo-react';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Selection, useViewStateActions } from '@dxos/react-ui-attention';
import { FactViewer } from '@dxos/react-ui-rdf';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { BrainOperation } from '#types';

import * as ConversationRoutine from '../../ConversationRoutine.ts';
import { BrainNamespace } from '../../namespace.ts';
import { type ConversationScope, useConversationMessages } from './use-conversation.ts';
import { useFacts } from './use-facts.ts';

export type ConversationFactsProps = {
  conversation: ConversationScope;
  /** The app-graph node of the chat or email, whose view a picked fact scrolls. */
  attendableId?: string;
};

/** The facts read from one conversation, newest message first, with the switch that starts and stops reading it. */
export const ConversationFacts = ({ conversation, attendableId }: ConversationFactsProps) => {
  const { t, dtLocale } = UiHooks.useTranslation(BrainNamespace.key);
  const { owner, uri } = conversation;
  const db = Obj.getDatabase(owner);
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const { invokePromise } = Hooks.useOperationInvoker();
  const readOnly = ToolkitHooks.useReadOnly();

  const stored = useFacts(client, db?.spaceId, uri);
  const { messages, deleted } = useConversationMessages(conversation);
  // A deleted message's facts leave the memory on the routine's next run; until then they are only hidden.
  const facts = useMemo(() => stored.filter(({ attribution }) => !deleted.has(attribution.source)), [stored, deleted]);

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

  return (
    <FactViewer.Root facts={facts} groupBy='source' sourceLabel={sourceLabel} onSelect={handleSelect}>
      <FactViewer.Toolbar views={false} />
      <FactViewer.List />
      {!readOnly && (
        <Panel.Footer>
          <Banner.Root valence={error ? 'error' : 'neutral'} icon='ph--brain--regular'>
            <Banner.Title>
              {t(
                enabled
                  ? 'extract-on.title'
                  : Mailbox.instanceOf(owner)
                    ? 'extract-mailbox.title'
                    : 'extract-chat.title',
              )}
            </Banner.Title>
            <Banner.Body>
              {error
                ? t('extract-failed.message', { error })
                : t(enabled ? 'extract-on.message' : 'extract-off.message')}
            </Banner.Body>
            <Button.Group>
              <Button.Root
                variant={enabled ? 'default' : 'primary'}
                data-testid='brain.facts.toggle'
                onClick={handleToggle}
              >
                {t(enabled ? 'extract-stop.button' : 'extract-start.button')}
              </Button.Root>
            </Button.Group>
          </Banner.Root>
        </Panel.Footer>
      )}
    </FactViewer.Root>
  );
};

ConversationFacts.displayName = 'ConversationFacts';
