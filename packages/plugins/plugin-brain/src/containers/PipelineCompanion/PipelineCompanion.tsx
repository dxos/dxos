//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';

import { BrainCapabilities } from '#types';

import { PipelinePanel } from './PipelinePanel.tsx';

/** The pipeline that filled the active space's memory. */
export const PipelineCompanion = () => {
  const registry = Hooks.useCapability(BrainCapabilities.FactStoreRegistry);
  const space = ToolkitHooks.useActiveSpace();
  return space ? <PipelinePanel registry={registry} spaceId={space.id} /> : null;
};

PipelineCompanion.displayName = 'PipelineCompanion';
