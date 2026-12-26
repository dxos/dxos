//
// Copyright 2026 DXOS.org
//

import { type EditorView } from '@codemirror/view';
import * as Atom from 'effect/reactivity/Atom';
import React, { useMemo } from 'react';

import { ActionToolbar, MenuBuilder, useMenuActions } from '@dxos/react-ui-menu';
import type * as Util from '@dxos/react-ui/Util';
import { createComment } from '@dxos/ui-editor';

import { translationKey } from '#translations';

import { addFormatting } from './formatting.ts';
import { type EditorToolbarState } from './types.ts';

export type SelectionToolbarProps = Util.ThemedClassName<{
  state: Atom.Atom<EditorToolbarState>;
  getView: () => EditorView;
  /** Offer to comment on the selection; for an editor with `comments()`. */
  showComment?: boolean;
}>;

/** The few actions that apply to selected text. */
export const SelectionToolbar = ({ classNames, state, getView, showComment = false }: SelectionToolbarProps) => {
  const actions = useMemo(
    () =>
      Atom.make((get) =>
        MenuBuilder.make()
          .subgraph(addFormatting(get(state), getView, ['strong', 'emphasis', 'link']))
          .subgraph(
            showComment &&
              ((builder) => {
                builder.separator('line').action(
                  'comment',
                  {
                    label: ['comment.label', { ns: translationKey }],
                    icon: 'ph--chat-text--regular',
                    iconOnly: true,
                    testId: 'editor.toolbar.comment',
                  },
                  () => {
                    createComment(getView());
                  },
                );
              }),
          )
          .build(),
      ),
    [state, getView, showComment],
  );
  const menuActions = useMenuActions(actions);

  return <ActionToolbar {...menuActions} alwaysActive classNames={classNames} />;
};

SelectionToolbar.displayName = 'SelectionToolbar';
