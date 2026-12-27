//
// Copyright 2024 DXOS.org
//

import { type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';

import { OperationInvoker } from '@dxos/operation';
import { comments } from '@dxos/ui-editor';

import {
  type CommentSyncOptions,
  type CommentSyncStore,
  type CommentTarget,
  createCommentSource,
} from './comment-source.ts';

/** Records the editor as the comment editor focused last (`CommentState.focused`), until it is destroyed. */
export const trackFocus = ({ registry, stateAtom }: CommentSyncStore, subject: string): Extension =>
  ViewPlugin.define((view) => ({
    update: (update) => {
      if (update.focusChanged && view.hasFocus && registry.get(stateAtom).focused?.view !== view) {
        registry.set(stateAtom, { ...registry.get(stateAtom), focused: { subject, view } });
      }
    },
    destroy: () => {
      const { focused, ...state } = registry.get(stateAtom);
      if (focused?.view === view) {
        registry.set(stateAtom, state);
      }
    },
  }));

/**
 * Construct comment-sync CodeMirror extensions for the string an editor binds.
 */
export const commentSync = (
  store: CommentSyncStore,
  target?: CommentTarget,
  invokePromise?: OperationInvoker.OperationInvoker['invokePromise'],
  options: CommentSyncOptions = {},
): Extension => {
  const source = createCommentSource(store, target, invokePromise, options);
  // The no-op keeps the comment facets present (so the editor never errors on their absence) while rendering nothing.
  if (!source) {
    return [comments({ id: 'noop' })];
  }

  return [
    trackFocus(store, source.objectId),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        source.updateNames();
      }
    }),
    comments({
      id: source.objectId,
      // Tag new comments with the review branch so they scope to the branch under review; main stays untagged.
      reviewBranch: source.reviewBranch,
      readonly: source.readonly,
      getComments: source.getComments,
      subscribe: source.subscribe,
      onCreate: source.onCreate,
      onDelete: source.onDelete,
      onUpdate: source.onUpdate,
      onSelect: ({ selection }) => source.onSelect(selection),
      onActivate: source.onActivate,
    }),
  ];
};
