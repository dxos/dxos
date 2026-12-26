//
// Copyright 2025 DXOS.org
//

import { type EditorView } from '@codemirror/view';

import type { ActionGroupBuilderFn } from '@dxos/react-ui-menu';
import { addLink } from '@dxos/ui-editor';

import { translationKey } from '#translations';

import { isReadonly } from './readonly.ts';
import { type EditorToolbarState } from './types.ts';

/** Add image action to the builder: it opens the host's picker, or without one inserts the markup to fill in. */
export const addImage =
  (state: EditorToolbarState, getView: () => EditorView, onImage?: () => void): ActionGroupBuilderFn =>
  (builder) => {
    builder.action(
      'image',
      {
        label: ['image.label', { ns: translationKey }],
        testId: 'editor.toolbar.image',
        icon: 'ph--image--regular',
        disabled: isReadonly(state) || state.blockType === 'codeblock',
      },
      () => {
        if (onImage) {
          onImage();
          return;
        }
        const view = getView();
        view.focus();
        addLink({ image: true })(view);
      },
    );
  };
