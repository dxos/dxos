//
// Copyright 2025 DXOS.org
//

import { type EditorView } from '@codemirror/view';

import type { ActionGroupBuilderFn, ToolbarMenuActionGroupProperties } from '@dxos/react-ui-menu';
import { addBlockquote, addCodeblock, insertTable, removeBlockquote, removeCodeblock } from '@dxos/ui-editor';

import { translationKey } from '#translations';

import { isReadonly } from './readonly.ts';
import { type EditorToolbarState } from './types.ts';

const blockTypes = {
  blockquote: 'ph--quotes--regular',
  codeblock: 'ph--code-block--regular',
  table: 'ph--table--regular',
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
          if (type === 'table' && !table) {
            continue;
          }
          const checked = type === value;
          group.action(
            type,
            {
              label: [`block.${type}.label`, { ns: translationKey }],
              checked,
              // A table replaces the line it lands on, so it is offered on a blank one and withheld
              // where it would clobber content — the condition was inverted.
              disabled: isReadonly(state) || (type === 'table' && !state.blankLine),
              icon,
            },
            () => {
              const view = getView();
              if (!view) {
                return;
              }

              switch (type) {
                case 'blockquote':
                  checked ? removeBlockquote(view) : addBlockquote(view);
                  break;
                case 'codeblock':
                  checked ? removeCodeblock(view) : addCodeblock(view);
                  break;
                case 'table':
                  insertTable(view);
                  break;
              }
            },
          );
        }
      },
    );
  };
