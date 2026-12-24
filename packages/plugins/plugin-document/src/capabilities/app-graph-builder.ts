//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as NavigationOperation from '@dxos/app-toolkit/NavigationOperation';
import * as ReadOnly from '@dxos/app-toolkit/ReadOnly';
import * as Operation from '@dxos/compute/Operation';
import { Obj, Ref } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { URI } from '@dxos/keys';

import { Markdown, MarkdownOperation } from '#types';

import { MarkdownNamespace } from '../namespace.ts';

/** Offers "Copy as rich text" on markdown documents, since a document never changes format in place. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const readOnly = yield* ReadOnly.atom;
    const extensions = yield* Effect.all([
      AppGraphBuilder.createTypeExtension({
        id: 'copyAsRichText',
        type: Markdown.Document,
        actions: (document, get) => {
          if (get(readOnly) || Markdown.getFormat(document) !== 'markdown') {
            return Effect.succeed([]);
          }

          return Effect.succeed([
            AppGraphNode.makeAction({
              id: MarkdownOperation.CopyAsRichText.meta.key,
              data: () =>
                Effect.gen(function* () {
                  const db = Obj.getDatabase(document);
                  invariant(db);
                  const { id } = yield* Operation.invoke(
                    MarkdownOperation.CopyAsRichText,
                    { doc: Ref.make(document) },
                    { spaceId: db.spaceId },
                  );
                  const { targets } = yield* Operation.invoke(
                    NavigationOperation.ResolveNavigationTargets,
                    { query: { uri: URI.make(id) } },
                    { spaceId: db.spaceId },
                  );
                  const [target] = targets;
                  if (target) {
                    yield* Operation.invoke(LayoutOperation.Open, { subject: [target.path] }, { spaceId: db.spaceId });
                  }
                }),
              properties: {
                label: ['copy-as-rich-text.label', { ns: MarkdownNamespace.key }],
                icon: 'ph--copy--regular',
                disposition: 'list-item',
              },
            }),
          ]);
        },
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
