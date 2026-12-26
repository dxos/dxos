//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Filter, Obj, Query } from '@dxos/echo';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import * as GraphNode from '@dxos/graph/GraphNode';
import { Profile } from '@dxos/pipeline-conversation';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as GraphHooks from '@dxos/plugin-graph/Hooks';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Channel, Message } from '@dxos/types';

import * as ConversationRoutine from '../ConversationRoutine.ts';
import { useFacts } from './use-facts.ts';

/** What a companion's facts were read from. */
export type ConversationScope = {
  /** The object that owns the messages, which is what a routine reads: a chat, or an email's mailbox. */
  readonly owner: ConversationRoutine.Subject;
  /** The conversation the memory files the facts under: the chat, or the email's thread. */
  readonly uri: string;
  /** The email thread, when the owner holds more than this one conversation. */
  readonly threadId?: string;
};

/** The conversation `subject` is or belongs to; undefined for anything else, such as a document. */
export const useConversation = (
  subject: Obj.Unknown | undefined,
  attendableId: string | undefined,
): ConversationScope | undefined => {
  const { graph } = ToolkitHooks.useAppGraph();
  // An email does not say which mailbox it is in; its app-graph node hangs from the mailbox's.
  const parent = GraphHooks.useNode(graph, attendableId && GraphNode.parentId(attendableId));
  return useMemo(() => {
    if (Obj.instanceOf(Message.Message, subject)) {
      return Mailbox.instanceOf(parent?.data)
        ? { owner: parent.data, uri: Profile.email.conversation(parent.data, subject), threadId: subject.threadId }
        : undefined;
    }
    return ConversationRoutine.isSubject(subject) && !Mailbox.instanceOf(subject)
      ? { owner: subject, uri: Profile.uriOf(subject) }
      : undefined;
  }, [subject, parent]);
};

/** The conversation's messages by the source their facts are filed under, and the sources of its deleted messages. */
export const useConversationMessages = ({ owner, threadId }: ConversationScope) => {
  const db = Obj.getDatabase(owner);
  const ownFeed = useResolveRef(Channel.instanceOf(owner) ? undefined : owner.feed);
  const backend = useResolveRef(Channel.instanceOf(owner) ? owner.backend.config : undefined);
  const feed = Channel.instanceOf(owner) ? backend && Channel.getFeed(owner) : ownFeed;
  const filter = threadId ? Filter.type(Message.Message, { threadId }) : Filter.type(Message.Message);
  const query = feed ? Query.select(filter).from(feed) : Query.select(Filter.nothing());
  const messages = useQuery(db, query);
  const deleted = useQuery(db, query.options({ deleted: 'only' }));
  return useMemo(
    () => ({
      messages: new Map(
        messages.flatMap((message) =>
          Obj.instanceOf(Message.Message, message) ? [[Profile.uriOf(owner, message.id), message] as const] : [],
        ),
      ),
      deleted: new Set(deleted.map(({ id }) => Profile.uriOf(owner, id))),
    }),
    [owner, messages, deleted],
  );
};

/** The facts read from the conversation's present messages, and those messages by source. */
export const useConversationFacts = (conversation: ConversationScope) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const stored = useFacts(client, Obj.getDatabase(conversation.owner)?.spaceId, conversation.uri);
  const { messages, deleted } = useConversationMessages(conversation);
  // A deleted message's facts leave the memory on the routine's next run; until then they are only hidden.
  const facts = useMemo(
    () => (stored ?? []).filter(({ attribution }) => !deleted.has(attribution.source)),
    [stored, deleted],
  );
  return { facts, messages };
};
