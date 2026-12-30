//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { useState } from 'react';

import { useManagerOptional, useViewState, useViewStateActions } from '@dxos/react-ui-attention';
import { ViewState } from '@dxos/react-ui-attention/types';
import { BrowserState, SchemaBrowserView } from '@dxos/react-ui-explorer';

import { type OntologyLayerState, ontologyLayerAspect } from '../ontology-layer.ts';

const ExplorerViewStateSchema = Schema.Struct({
  /** The view that is shown; the article's first when unset or no longer one. */
  view: Schema.optional(Schema.String),
  /** Which types the schema draws. */
  scope: Schema.optional(Schema.String),
  /** The type the browser was opened on from the schema. */
  browsed: Schema.optional(Schema.String),
  browser: Schema.optional(BrowserState),
  schema: Schema.optional(SchemaBrowserView),
  /** Whether the schema's boxes list their fields; unset until the viewer chooses. */
  detailed: Schema.optional(Schema.Boolean),
});

export type ExplorerViewState = Schema.Schema.Type<typeof ExplorerViewStateSchema>;

/** This viewer's place in each explorer (localStorage), keyed by the explorer's URI. */
export const explorerViewAspect = ViewState.define<
  ExplorerViewState,
  Schema.Codec.Encoded<typeof ExplorerViewStateSchema>
>({
  key: 'explorer-view',
  backend: 'local',
  schema: ExplorerViewStateSchema,
  defaultValue: () => ({}),
});

type Update = (change: (state: ExplorerViewState) => ExplorerViewState) => void;

/**
 * The type the views of an explorer are on: the one the browser's first column lists, which the viewer may have changed
 * there, or else the one that was chosen in the schema.
 */
export const getBrowsedTypename = ({ browser, browsed }: ExplorerViewState): string | undefined => {
  const source = browser?.columns[0]?.source;
  return source?.kind === 'type' ? source.typename : browsed;
};

/** A viewer's place in an explorer, which lasts while the article is mounted where nothing provides view state. */
export const useExplorerViewState = (contextId: string | undefined): [ExplorerViewState, Update] => {
  const manager = useManagerOptional();
  const kept = useViewState(explorerViewAspect, contextId);
  const { update } = useViewStateActions(explorerViewAspect, contextId);
  const [own, setOwn] = useState<ExplorerViewState>({});
  return manager && contextId ? [kept, update] : [own, setOwn];
};

/** The layer an ontology is on, which lasts while the article is mounted where nothing provides view state. */
export const useOntologyLayer = (
  contextId: string | undefined,
): [OntologyLayerState, (state: OntologyLayerState) => void] => {
  const manager = useManagerOptional();
  const kept = useViewState(ontologyLayerAspect, contextId);
  const { set } = useViewStateActions(ontologyLayerAspect, contextId);
  const [own, setOwn] = useState<OntologyLayerState>({});
  return manager && contextId ? [kept, set] : [own, setOwn];
};
