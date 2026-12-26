//
// Copyright 2026 DXOS.org
//

import { redo, undo } from '@codemirror/commands';
import { type EditorView } from '@codemirror/view';

import type { ActionGroupBuilderFn } from '@dxos/react-ui-menu';

import { translationKey } from '#translations';

import { isReadonly } from './readonly.ts';
import { type EditorToolbarState } from './types.ts';

/** Add undo and redo actions to the builder. */
export const addHistory =
  (state: EditorToolbarState, getView: () => EditorView): ActionGroupBuilderFn =>
  (builder) => {
    for (const [id, command, enabled, icon] of [
      ['undo', undo, state.canUndo, 'ph--arrow-counter-clockwise--regular'],
      ['redo', redo, state.canRedo, 'ph--arrow-clockwise--regular'],
    ] as const) {
      builder.action(
        id,
        {
          label: [`${id}.label`, { ns: translationKey }],
          icon,
          disabled: isReadonly(state) || !enabled,
          testId: `editor.toolbar.${id}`,
        },
        () => {
          const view = getView();
          view.focus();
          command(view);
        },
      );
    }
  };
