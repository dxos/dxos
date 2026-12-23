//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import * as AttentionCapabilities from '@dxos/plugin-attention/AttentionCapabilities';
import * as MarkdownCapabilities from '@dxos/plugin-document/MarkdownCapabilities';
import { Selection } from '@dxos/react-ui-attention/types';
import { createComment } from '@dxos/ui-editor/headless';
import * as Position from '@dxos/util/Position';

import { CommentCapabilities, CommentOperation } from '#types';

import { ReviewNamespace } from '../namespace.ts';
// Not the `../util` barrel: it re-exports `author-hue`, whose palette lookup is UI-only.
import { findCommentConfig, getCommentConfig } from '../util/commentable.ts';
import { getFocusedEditor } from '../util/focused-editor.ts';
import { getAnchor } from '../util/message.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const capabilities = yield* Capability.Service;
    // Read through the atom: a config contributed after the relation expands has to reach the matcher.
    const commentConfigsAtom = yield* Capability.atom(AppCapabilities.CommentConfig);
    const commentScopesAtom = yield* Capability.atom(AppCapabilities.CommentScope);

    const getAnchorResolver = (typename: string) =>
      capabilities.getAll(AppCapabilities.AnchorResolver).find(({ key }) => key === typename);

    const extensions = yield* Effect.all([
      AppGraphBuilder.createExtension({
        id: 'commentsCompanion',
        relation: AppNode.companion,
        match: (node, get) =>
          findCommentConfig(get(commentConfigsAtom), node.data) ||
          get(commentScopesAtom).some((scope) => scope.resolve(node.data, get))
            ? Option.some(node)
            : Option.none(),
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: 'comments',
              label: ['comments.label', { ns: ReviewNamespace.key }],
              icon: 'ph--chat-text--regular',
              data: 'comments',
              position: Position.first,
            }),
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'commentToolbar',
        match: (node, get) =>
          findCommentConfig(get(commentConfigsAtom), node.data) ? Option.some(node) : Option.none(),
        actions: (matched) => {
          const object = matched.data;
          const objectUri = Obj.getURI(object);
          const viewState = capabilities.get(AttentionCapabilities.ViewState);
          // The texts the node's comments cover: the object's, and those of the objects its scopes add (a spec's
          // features). Read when the action runs, since a feature added after the node's actions were built counts too.
          const urisAtom = Atom.make((get) => [
            objectUri,
            ...get(commentScopesAtom).flatMap(
              (scope) => scope.resolve(object, get)?.targets.map((target) => Obj.getURI(target)) ?? [],
            ),
          ]);

          return Effect.succeed([
            {
              id: 'comment',
              data: Effect.fnUntraced(function* () {
                const config = getCommentConfig(capabilities, object);
                if (!config) {
                  return;
                }

                // Route editor-backed objects through the editor's create-comment command so the
                // anchor snaps to the largest logical region (the diff hunk under the cursor, else
                // the word) and the thread is branch-tagged by the editor's comment extension. The
                // view registry is keyed by attendable id, so look it up by document id (the object
                // URI) instead. Fall back to the raw selection for objects without a live editor.
                const view = capabilities.getAll(MarkdownCapabilities.EditorViews)[0]?.getByDocumentId(objectUri)?.view;
                if (view) {
                  createComment(view);
                  return;
                }

                if (
                  capabilities.getAll(MarkdownCapabilities.RichEditors)[0]?.getByDocumentId(objectUri)?.createComment()
                ) {
                  return;
                }

                // Else the comment editor focused last on one of the node's texts: a spec's, or a feature field drawn in it.
                const registry = capabilities.get(Capabilities.AtomRegistry);
                const fieldView = getFocusedEditor(
                  registry.get(capabilities.get(CommentCapabilities.State)),
                  registry.get(urisAtom),
                );
                if (fieldView) {
                  createComment(fieldView);
                  return;
                }

                // Fallback (non-editor objects): anchor to the current selection, or comment on the whole object.
                const typename = Obj.getTypename(object);
                const selection = viewState.get(Selection.aspect, objectUri);
                const cursorAnchor =
                  config.comments !== 'anchored'
                    ? undefined
                    : config.anchorFromSelection
                      ? config.anchorFromSelection(object, selection)
                      : getAnchor(selection);
                yield* Operation.invoke(CommentOperation.Create, {
                  anchor: cursorAnchor,
                  name:
                    cursorAnchor && typename ? getAnchorResolver(typename)?.getText(object, cursorAnchor) : undefined,
                  subject: object,
                });
              }),
              properties: {
                label: ['add-comment.label', { ns: ReviewNamespace.key }],
                icon: 'ph--chat-text--regular',
                disposition: 'toolbar',
                // Always enabled: the create-comment command snaps to a sensible region, so a precise
                // selection is not required. (The toolbar is disabled wholesale in read-only mode.)
                disabled: false,
                testId: 'comments.comment.add',
              },
            },
          ]);
        },
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
