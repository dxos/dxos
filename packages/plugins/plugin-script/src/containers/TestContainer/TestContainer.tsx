//
// Copyright 2025 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import { Context } from '@dxos/context';
import { Entity } from '@dxos/echo';
import { FunctionsServiceClient } from '@dxos/edge-compute';
import * as Panel from '@dxos/react-ui/Panel';

import { TestPanel } from '#components';
import { useDeployDeps } from '#hooks';
import { Script } from '#types';

export type TestContainerProps = {
  role: string;
  script: Script.Script;
};

export const TestContainer = ({ role, script }: TestContainerProps) => {
  const { client, existingFunctionId } = useDeployDeps({ script });
  const spaceId = Entity.getDatabase(script)?.spaceId;

  const functionsClient = useMemo(() => FunctionsServiceClient.fromClient(client), [client]);

  const handleInvoke = useCallback(
    async (input: unknown) => {
      if (!existingFunctionId) {
        throw new Error('Function not deployed');
      }
      return functionsClient.invoke(Context.default(), script, input, { spaceId });
    },
    [script, existingFunctionId, functionsClient, spaceId],
  );

  return (
    <Panel.Root role={role} width='document'>
      <Panel.Body asChild>
        <TestPanel onInvoke={existingFunctionId ? handleInvoke : undefined} />
      </Panel.Body>
    </Panel.Root>
  );
};

TestContainer.displayName = 'TestContainer';
