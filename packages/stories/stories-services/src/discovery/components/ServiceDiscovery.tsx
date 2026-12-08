//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode } from 'react';

import * as Layout from '@dxos/react-ui/Layout';

import { type DiscoveryState } from '../types.ts';
import { ArtifactPanel } from './ArtifactPanel.tsx';
import { AssistantPanel } from './AssistantPanel.tsx';
import { RegistryBar } from './RegistryBar.tsx';
import { ScriptStack } from './ScriptStack.tsx';
import { ServicePanel } from './ServicePanel.tsx';

export type ServiceDiscoveryProps = {
  state: DiscoveryState;
  /** Controls shown at the end of the registry bar, e.g. a replay's toolbar. */
  toolbar?: ReactNode;
};

/**
 * An agent session across service registries: the registries along the top; the conversation, the scripts it ran over
 * the services they touched, and what it produced below.
 */
export const ServiceDiscovery = ({ state, toolbar }: ServiceDiscoveryProps) => (
  <Layout.Grid rows={['min', 'fill']} classNames='dx-fill bg-base-surface' data-testid='service-discovery'>
    <Layout.Flex align='center' justify='between' gap='md' classNames='p-2 border-b border-separator'>
      <RegistryBar registries={state.registries} services={state.services} />
      {toolbar}
    </Layout.Flex>
    <Layout.Grid cols={['26rem', 'fill', '24rem']} grow>
      <AssistantPanel transcript={state.transcript} scripts={state.scripts} now={state.now} />
      <Layout.Grid rows={[1, 1]} grow classNames='border-x border-separator'>
        <ScriptStack scripts={state.scripts} now={state.now} />
        <Layout.Grid rows={['fill']} grow classNames='border-t border-separator'>
          <ServicePanel
            services={state.services}
            registries={state.registries}
            budgetUsd={state.budgetUsd}
            spentUsd={state.spentUsd}
          />
        </Layout.Grid>
      </Layout.Grid>
      <ArtifactPanel artifacts={state.artifacts} services={state.services} />
    </Layout.Grid>
  </Layout.Grid>
);
