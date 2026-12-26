//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type { EditorView } from '@codemirror/view';
import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';

import { BrainNamespace } from '../namespace.ts';

/** Each space's memory as a FactStore, for surfaces and stories that read through one. */
export const FactStoreRegistry = Capability.makeSingleton<
  import('../capabilities/fact-store-registry.ts').FactStoreRegistry
>()(`${BrainNamespace.key}.capability.factStoreRegistry`);

/** The editors open on documents and outlines, by the URI of the article. */
export type ArticleEditors = {
  readonly register: (article: string, view: EditorView) => () => void;
  readonly get: (article: string) => EditorView | undefined;
};

export const ArticleEditors = Capability.makeSingleton<ArticleEditors>()(
  `${BrainNamespace.key}.capability.articleEditors`,
);

/** Writable atom holding the fact-analysis {@link BrainSettings.Settings} (model/provider/strict). */
export const Settings = Capability.makeSingleton<Atom.Writable<import('./BrainSettings.ts').Settings>>()(
  `${BrainNamespace.key}.capability.settings`,
);
