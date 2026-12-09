//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import { type ChatEditorProps } from '@dxos/react-ui-chat';
import { insertAtCursor } from '@dxos/ui-editor';

import { api } from '../client.ts';
import { displayName, glyphOf } from '../glyphs.ts';

type Menu = NonNullable<ChatEditorProps['menu']>;

const MAX_MENTIONS = 20;

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * A mention of a tree node, written as the agent writes its own code links, so the message shows it as
 * one and the agent reads the id it can query.
 */
export const mentionText = (id: string, label: string): string =>
  `<reference ref="${escape(id)}">${escape(label)}</reference> `;

const MENTION = /<reference ref="[^"]*">([^<]*)<\/reference>/g;

const unescape = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

/** A sent prompt as its bubble shows it: each mention by its name, as the user read it while typing. */
export const mentionLabels = (text: string): string =>
  text.replace(MENTION, (_whole, label: string) => unescape(label));

/** The prompt's `@` menu: code items by name, as ⌘P finds them; picking one inserts a mention of it. */
export const useCodeMentions = (): Menu =>
  useMemo(
    (): Menu => ({
      trigger: ['@'],
      filter: false,
      placeholder: false,
      getMenu: async ({ text }) => {
        const hits = text.trim() === '' ? [] : await api.search(text.trim()).catch(() => []);
        return [
          {
            id: 'code',
            items: hits.slice(0, MAX_MENTIONS).map((hit) => {
              const label = displayName(hit.node);
              return {
                id: hit.node.id,
                label,
                icon: glyphOf(hit.node)?.icon,
                onSelect: ({ view }) =>
                  insertAtCursor(view, view.state.selection.main.head, mentionText(hit.node.id, label)),
              };
            }),
          },
        ];
      },
    }),
    [],
  );
