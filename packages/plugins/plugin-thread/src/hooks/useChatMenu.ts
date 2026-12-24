//
// Copyright 2026 DXOS.org
//

import { useCallback, useMemo } from 'react';

import * as ObjectCombobox from '@dxos/app-toolkit/ObjectCombobox';
import { type Database, Obj } from '@dxos/echo';
import { type Identity, type Space } from '@dxos/halo';
import {
  type EditorMenuGroup,
  type EditorMenuItem,
  LINK_TRIGGER,
  type UseEditorMenuProps,
  getLinkMenuItems,
} from '@dxos/react-ui-editor';
import { type Mention } from '@dxos/react-ui-thread';
import { type ObjectLinkResolver, createObjectLinkResolver, insertAtCursor } from '@dxos/ui-editor';
import { hues } from '@dxos/ui-types';

import { getMessageMetadata, isLeadingTrigger } from '../util.ts';

const MAX_OBJECTS = 20;

const toHue = (value?: string) => hues.find((hue) => hue === value);

export type ChatCommand = {
  /** Typed after `/`. */
  name: string;
  label: string;
  icon: string;
  run: () => void;
};

const NO_COMMANDS: readonly ChatCommand[] = [];

export type UseChatMenuProps = {
  db?: Database.Database;
  members: readonly Space.Member[];
  identity?: Identity.Info;
  /** Offered as `@name` ahead of the people, where the assistant replies in this chat. */
  agentName?: string;
  /** The object the chat belongs to, which is not offered. */
  subject?: Obj.Unknown;
  commands?: readonly ChatCommand[];
};

export type ChatMenu = {
  /** The people an `@name` can refer to. */
  mentions: readonly Mention[];
  menu: UseEditorMenuProps;
  resolveLink?: ObjectLinkResolver;
};

/** The menus of a chat's input: `@` inserts a person or the assistant as `@name`, `+` links an object, and a leading `/` runs a command. */
export const useChatMenu = ({
  db,
  members,
  identity,
  agentName,
  subject,
  commands = NO_COMMANDS,
}: UseChatMenuProps): ChatMenu => {
  // Compared by content: the member list also changes with presence, and a new list rebuilds the editor being typed in.
  const agentHue = agentName && getMessageMetadata('', undefined, { name: agentName }).authorAvatarProps?.hue;
  const mentionsKey = JSON.stringify([
    ...(agentName ? [{ name: agentName, hue: agentHue }] : []),
    ...members.flatMap((member): Mention[] => {
      const { authorName, authorAvatarProps } = getMessageMetadata(member.did ?? '', member);
      return authorName && member.did ? [{ name: authorName, hue: authorAvatarProps?.hue }] : [];
    }),
  ]);
  const mentions = useMemo<Mention[]>(() => JSON.parse(mentionsKey), [mentionsKey]);
  const ownDid = identity?.did;

  const getPeople = useCallback(
    (query: string) =>
      members.flatMap((member): EditorMenuItem[] => {
        const { authorName: name, authorAvatarProps } = getMessageMetadata(member.did ?? '', member);
        if (!name || !member.did || member.did === ownDid || !name.toLowerCase().includes(query)) {
          return [];
        }
        return [
          {
            id: member.did,
            label: name,
            icon: 'ph--user--regular',
            iconHue: toHue(authorAvatarProps?.hue),
            onSelect: ({ view, head }) => insertAtCursor(view, head, `@${name} `),
          },
        ];
      }),
    [members, ownDid],
  );

  const getAgent = useCallback(
    (query: string): EditorMenuItem[] =>
      agentName?.toLowerCase().includes(query)
        ? [
            {
              id: 'agent',
              label: agentName,
              icon: 'ph--sparkle--regular',
              iconHue: toHue(agentHue),
              onSelect: ({ view, head }) => insertAtCursor(view, head, `@${agentName} `),
            },
          ]
        : [],
    [agentName, agentHue],
  );

  const notSubject = useCallback((object: Obj.Unknown) => object.id !== subject?.id, [subject?.id]);
  const search = ObjectCombobox.useSearch(db, { filter: notSubject, limit: MAX_OBJECTS });
  const getObjects = useCallback(
    (query: string) =>
      getLinkMenuItems(query, async (text) =>
        (await search(text))?.map(({ object, ...option }) => ({ ...option, uri: Obj.getURI(object) })),
      ),
    [search],
  );

  const getCommands = useCallback(
    (query: string) =>
      commands
        .filter(({ name, label }) => name.startsWith(query) || label.toLowerCase().includes(query))
        .map(({ name, label, icon, run }): EditorMenuItem => ({ id: name, label, icon, onSelect: run })),
    [commands],
  );

  const getMenu = useCallback<NonNullable<UseEditorMenuProps['getMenu']>>(
    async ({ text, trigger, state, pos }): Promise<EditorMenuGroup[]> => {
      const query = text.trim().toLowerCase();
      switch (trigger) {
        case '@': {
          // Untrimmed, so that a space after a whole name closes the menu, and one within a name narrows it.
          const name = text.toLowerCase();
          return [{ id: 'people', items: [...getAgent(name), ...getPeople(name)] }];
        }
        case LINK_TRIGGER:
          return [{ id: 'objects', items: await getObjects(query) }];
        case '/':
          // A command is the whole message.
          return [{ id: 'commands', items: isLeadingTrigger({ text, trigger, state, pos }) ? getCommands(query) : [] }];
        default:
          return [];
      }
    },
    [getAgent, getPeople, getObjects, getCommands],
  );

  const menu = useMemo<UseEditorMenuProps>(
    () => ({
      trigger: ['@', LINK_TRIGGER, '/'],
      multiWordTriggers: ['@', LINK_TRIGGER],
      filter: false,
      placeholder: false,
      getMenu,
    }),
    [getMenu],
  );
  const resolveLink = useMemo(() => db && createObjectLinkResolver(db), [db]);

  return { mentions, menu, resolveLink };
};
