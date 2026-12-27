//
// Copyright 2025 DXOS.org
//

import { type EditorView } from '@codemirror/view';

import type { ActionGroupBuilderFn, ToolbarMenuActionGroupProperties } from '@dxos/react-ui-menu';
import { insertTable, toggleBlockquote, toggleCodeblock } from '@dxos/ui-editor';

import { translationKey } from '#translations';

import { isReadonly } from './readonly.ts';
import { type EditorToolbarState } from './types.ts';

const blockTypes = {
  blockquote: 'ph--quotes--regular',
  codeblock: 'ph--code-block--regular',
};

export type BlocksOptions = {
  /** Offer the table. */
  table?: boolean;
};

/** Add block actions to the builder. */
export const addBlocks =
  (state: EditorToolbarState, getView: () => EditorView, { table = true }: BlocksOptions = {}): ActionGroupBuilderFn =>
  (builder) => {
    const value = state?.blockQuote ? 'blockquote' : (state.blockType ?? '');
    builder.group(
      'block',
      {
        label: ['block.label', { ns: translationKey }],
        iconOnly: true,
        variant: 'toggleGroup',
        selectCardinality: 'single',
        value,
        disabled: isReadonly(state),
      } as ToolbarMenuActionGroupProperties,
      (group) => {
        for (const [type, icon] of Object.entries(blockTypes)) {
          const checked = type === value;
          group.action(
            type,
            {
              label: [`block.${type}.label`, { ns: translationKey }],
              testId: `editor.toolbar.${type}`,
              checked,
              disabled: isReadonly(state),
              icon,
            },
            () => {
              const view = getView();
              if (!view) {
                return;
              }

              // Toggled by the editor's own state, which the toolbar's follows with a delay.
              switch (type) {
                case 'blockquote':
                  toggleBlockquote(view);
                  break;
                case 'codeblock':
                  toggleCodeblock(view);
                  break;
              }
            },
          );
        }
      },
    );
    if (table) {
      builder.action(
        'table',
        {
          label: ['block.table.label', { ns: translationKey }],
          testId: 'editor.toolbar.table',
          icon: 'ph--table--regular',
          iconOnly: true,
          // A table takes no other table in its cells.
          disabled: isReadonly(state) || state.blockType === 'tablecell',
        },
        () => insertTable(getView()),
      );
    }
  };
