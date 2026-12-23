//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type SpaceId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { FactViewer } from '@dxos/react-ui-rdf';

import { useFacts } from './use-facts.ts';

export type FactsCompanionProps = {
  /** The space whose facts are shown; defaults to the active space. */
  spaceId?: SpaceId;
};

/**
 * Companion surface rendering the semantic facts in a space's memory (populated by the analysis pipeline) through the
 * presentational {@link FactViewer}: the given space's, else the active space's.
 */
export const FactsCompanion = ({ spaceId }: FactsCompanionProps) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const space = ToolkitHooks.useActiveSpace();
  const facts = useFacts(client, spaceId ?? space?.id);
  return <FactViewer.Root facts={facts} />;
};

FactsCompanion.displayName = 'FactsCompanion';
