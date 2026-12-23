//
// Copyright 2026 DXOS.org
//

import { useCallback, useMemo } from 'react';

import * as ObjectCombobox from '@dxos/app-toolkit/ObjectCombobox';
import { type Database, type Obj } from '@dxos/echo';
import { type Identity, type Space } from '@dxos/halo';
import { type EditorMenuGroup, type EditorMenuItem, type UseEditorMenuProps } from '@dxos/react-ui-editor';
import { type Mention } from '@dxos/react-ui-thread';
import { type ObjectLinkResolver, createObjectLinkResolver, insertAtCursor, objectLinkText } from '@dxos/ui-editor';
import { hues } from '@dxos/ui-types';

import { getMessageMetadata } from '../util.ts';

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

/** The menus of a chat's input: `@` inserts a person as `@name`, `+` links an object, and a leading `/` runs a command. */
export const useChatMenu = ({ db, members, identity, subject, commands = NO_COMMANDS }: UseChatMenuProps): ChatMenu => {
  // Compared by content: the member list also changes with presence, and a new list rebuilds the editor being typed in.
  const mentionsKey = JSON.stringify(
    members.flatMap((member): Mention[] => {
      const { authorName, authorAvatarProps } = getMessageMetadata(member.did ?? '', member);
      return authorName && member.did ? [{ name: authorName, hue: authorAvatarProps?.hue }] : [];
    }),
  );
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

  const notSubject = useCallback((object: Obj.Unknown) => object.id !== subject?.id, [subject?.id]);
  const search = ObjectCombobox.useSearch(db, { filter: notSubject, limit: MAX_OBJECTS });
  const getObjects = useCallback(
    async (query: string) => {
      // `+1` is a reply, not a search.
      if (/^\d/.test(query)) {
        return [];
      }
      return ((await search(query)) ?? []).map(({ id, label, icon, iconHue }): EditorMenuItem => ({
        id,
        label,
        icon,
        iconHue: toHue(iconHue),
        onSelect: ({ view, head }) => insertAtCursor(view, head, `${objectLinkText(label, id)} `),
      }));
    },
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
    async ({ text, trigger, state }): Promise<EditorMenuGroup[]> => {
      const query = text.trim().toLowerCase();
      switch (trigger) {
        case '@':
          return [{ id: 'people', items: getPeople(query) }];
        case '+':
          return [{ id: 'objects', items: await getObjects(query) }];
        case '/':
          // A command is the whole message.
          return [{ id: 'commands', items: state.sliceDoc(0, 1) === '/' ? getCommands(query) : [] }];
        default:
          return [];
      }
    },
    [getPeople, getObjects, getCommands],
  );

  const menu = useMemo<UseEditorMenuProps>(
    () => ({ trigger: ['@', '+', '/'], multiWordTriggers: ['@', '+'], filter: false, placeholder: false, getMenu }),
    [getMenu],
  );
  const resolveLink = useMemo(() => db && createObjectLinkResolver(db), [db]);

  return { mentions, menu, resolveLink };
};
