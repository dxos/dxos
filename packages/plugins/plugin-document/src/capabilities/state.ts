//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AttentionCapabilities from '@dxos/plugin-attention/AttentionCapabilities';

import { MarkdownCapabilities } from '#types';

import { createEditorViewStateStore } from './editor-view-state.ts';

/** Entries keyed by attendable id, also found by the document they show. */
const createRegistry = <Entry extends { documentId: string }>() => {
  const entries = new Map<string, Entry>();
  return {
    register: (attendableId: string, entry: Entry) => {
      entries.set(attendableId, entry);
    },
    unregister: (attendableId: string) => {
      entries.delete(attendableId);
    },
    get: (attendableId: string) => entries.get(attendableId),
    getByDocumentId: (documentId: string) => {
      for (const entry of entries.values()) {
        if (entry.documentId === documentId) {
          return entry;
        }
      }
      return undefined;
    },
  };
};

const createEditorViewRegistry = (): MarkdownCapabilities.EditorViewRegistry => {
  const registry = createRegistry<MarkdownCapabilities.EditorViewEntry>();
  return {
    ...registry,
    register: (attendableId, view, documentId) => registry.register(attendableId, { view, documentId }),
  };
};

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    // Resolve the view-state Manager contributed by plugin-attention (declared in `requires` so
    // this module activates only once it lands — see dx.config.ts).
    const viewState = yield* AttentionCapabilities.ViewState;
    const editorState = createEditorViewStateStore(viewState);

    const editorViews = createEditorViewRegistry();
    const richEditors: MarkdownCapabilities.RichEditorRegistry = createRegistry<MarkdownCapabilities.RichEditorEntry>();

    return [
      Capability.contribute(MarkdownCapabilities.EditorState, editorState),
      Capability.contribute(MarkdownCapabilities.EditorViews, editorViews),
      Capability.contribute(MarkdownCapabilities.RichEditors, richEditors),
    ];
  }),
);
