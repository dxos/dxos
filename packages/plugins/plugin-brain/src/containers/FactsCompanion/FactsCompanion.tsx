//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import { type SpaceId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { FactViewer } from '@dxos/react-ui-rdf';

import { ConversationFacts } from './ConversationFacts.tsx';
import { useConversation } from './use-conversation.ts';
import { useFacts } from './use-facts.ts';

export type FactsCompanionProps = {
  /** The object the facts are shown beside; none for the active space's facts. */
  companionTo?: Obj.Unknown;
  /** The app-graph node of that object. */
  attendableId?: string;
};

/**
 * The facts in a space's memory: beside a chat or an email, those read from it; beside anything else, the whole space's.
 */
export const FactsCompanion = ({ companionTo, attendableId }: FactsCompanionProps) => {
  const conversation = useConversation(companionTo, attendableId);
  const spaceId = companionTo && Obj.getDatabase(companionTo)?.spaceId;
  return conversation ? (
    <ConversationFacts key={conversation.uri} conversation={conversation} attendableId={attendableId} />
  ) : (
    <SpaceFacts spaceId={spaceId} />
  );
};

FactsCompanion.displayName = 'FactsCompanion';

const SpaceFacts = ({ spaceId }: { spaceId?: SpaceId }) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const space = ToolkitHooks.useActiveSpace();
  const facts = useFacts(client, spaceId ?? space?.id);
  return <FactViewer.Root facts={facts} />;
};
