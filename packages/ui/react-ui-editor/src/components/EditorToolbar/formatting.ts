//
// Copyright 2025 DXOS.org
//

import { type EditorView } from '@codemirror/view';

import type { ActionGroupBuilderFn, ToolbarMenuActionGroupProperties } from '@dxos/react-ui-menu';
import { type Formatting, Inline, addLink, removeLink, setStyle } from '@dxos/ui-editor';

import { translationKey } from '#translations';

import { isReadonly } from './readonly.ts';
import { type EditorToolbarState } from './types.ts';

const formats = {
  strong: 'ph--text-b--regular',
  emphasis: 'ph--text-italic--regular',
  strikethrough: 'ph--text-strikethrough--regular',
  code: 'ph--code--regular',
  link: 'ph--link--regular',
};

type Format = keyof typeof formats;

/** Add formatting actions to the builder: all of them, or those of `types`. */
export const addFormatting =
  (state: EditorToolbarState, getView: () => EditorView, types?: readonly Format[]): ActionGroupBuilderFn =>
  (builder) => {
    const formatting: Formatting = state;
    builder.group(
      'formatting',
      {
        label: ['formatting.label', { ns: translationKey }],
        iconOnly: true,
        variant: 'toggleGroup',
        selectCardinality: 'multiple',
        value: Object.keys(formats).filter((key) => !!formatting[key as keyof Formatting]),
        disabled: isReadonly(state),
      } as ToolbarMenuActionGroupProperties,
      (group) => {
        for (const [type, icon] of Object.entries(formats).filter(
          ([type]) => !types || types.some((id) => id === type),
        )) {
          const checked = !!formatting[type as keyof Formatting];
          group.action(
            type,
            {
              label: [`formatting.${type}.label`, { ns: translationKey }],
              testId: `editor.toolbar.${type}`,
              checked,
              icon,
              disabled: isReadonly(state),
            },
            () => {
              const view = getView();
              if (!view) {
                return;
              }

              if (type === 'link') {
                checked ? removeLink(view) : addLink()(view);
                return;
              }

              setStyle(
                type === 'strong'
                  ? Inline.Strong
                  : type === 'emphasis'
                    ? Inline.Emphasis
                    : type === 'strikethrough'
                      ? Inline.Strikethrough
                      : Inline.Code,
                !checked,
              )(view);
            },
          );
        }
      },
    );
  };
