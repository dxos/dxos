//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { FactViewer } from '@dxos/react-ui-rdf';

import { useFacts } from '../../hooks/use-facts.ts';
import { listedFacts } from '../../names.ts';

/** The facts in the active space's memory. */
export const FactsCompanion = () => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const space = ToolkitHooks.useActiveSpace();
  const stored = useFacts(client, space?.id);
  const facts = useMemo(() => listedFacts(stored ?? []), [stored]);
  return <FactViewer.Root facts={facts} />;
};

FactsCompanion.displayName = 'FactsCompanion';
