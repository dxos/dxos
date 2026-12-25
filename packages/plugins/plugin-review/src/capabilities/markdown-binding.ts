//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import { Obj, Type } from '@dxos/echo';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownCapabilities from '@dxos/plugin-document/MarkdownCapabilities';

import { useMarkdownEditorBinding } from '#hooks';
import { ReviewCapabilities } from '#types';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return [
      // The markdown editor's version-aware subject binding + review affordances — markdown owns the
      // socket, versioning owns the behaviour (same inversion as the comment-sync extension).
      Capability.contribute(MarkdownCapabilities.EditorBindingHook, useMarkdownEditorBinding),
      // Gates the History companion for markdown documents: versions are anchored to markdown text.
      Capability.contribute(ReviewCapabilities.HistoryProvider, {
        id: Type.getTypename(Markdown.Document),
        getTarget: (object) =>
          Obj.instanceOf(Markdown.Document, object) && Markdown.getFormat(object) === 'markdown'
            ? object.content.target
            : undefined,
      }),
    ];
  }),
);
