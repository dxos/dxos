//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Routine from '@dxos/compute/Routine';
import { generateName } from '@dxos/display-name';
import { Filter, Obj, Ref } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { useObject, useQuery } from '@dxos/echo-react';
import * as GraphNode from '@dxos/graph/GraphNode';
import { useMembers } from '@dxos/halo-react';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Selection, useViewStateActions } from '@dxos/react-ui-attention';
import { FactViewer } from '@dxos/react-ui-rdf';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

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
  const sourceLabel = useCallback(
    (source: string) => {
      const message = messages.get(source);
      const fact = facts.find(({ attribution }) => attribution.source === source);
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
    [messages, facts, members, dtLocale],
  );

  const { set: select } = useViewStateActions(Selection.aspect, attendableId);
  const handleSelect = useCallback(
    ({ attribution }: Fact.Fact) => {
      const message = messages.get(attribution.source);
      if (!message) {
        return;
      }
      if (Mailbox.instanceOf(owner)) {
        // Every message of a mailbox hangs from the node this one hangs from.
        const parent = attendableId && GraphNode.parentId(attendableId);
        if (parent) {
          void invokePromise(LayoutOperation.Open, { subject: [GraphNode.qualifyId(parent, message.id)] });
        }
      } else {
        select({ mode: 'single', id: message.id });
      }
    },
    [messages, owner, attendableId, invokePromise, select],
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
      <FactViewer.Toolbar />
      <FactViewer.List />
      {!readOnly && (
        <Panel.Footer>
          <p className='px-2 pt-2 text-sm text-fg-muted'>
            {error ? t('extract-failed.message', { error }) : t(enabled ? 'extract-on.message' : 'extract-off.message')}
          </p>
          <Toolbar.Root>
            <Button.Root
              icon={enabled ? 'ph--stop--regular' : 'ph--brain--regular'}
              label={t(
                enabled
                  ? 'extract-stop.button'
                  : Mailbox.instanceOf(owner)
                    ? 'extract-mailbox.button'
                    : 'extract-chat.button',
              )}
              variant={enabled ? 'default' : 'primary'}
              data-testid='brain.facts.toggle'
              onClick={handleToggle}
            />
          </Toolbar.Root>
        </Panel.Footer>
      )}
    </FactViewer.Root>
  );
};

ConversationFacts.displayName = 'ConversationFacts';
