//
// Copyright 2025 DXOS.org
//

import wasmUrl from 'esbuild-wasm/esbuild.wasm?url';
import { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Script from '@dxos/compute/Script';
import { type Database, Obj } from '@dxos/echo';
import { initializeBundler } from '@dxos/edge-compute/bundler';
import { invariant } from '@dxos/invariant';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { useClient } from '@dxos/react-client';

import { ScriptOperation } from '#types';

import { type Template } from '../templates/index.ts';
import { deployScript } from '../util/index.ts';

type DeploymentStatus = 'idle' | 'pending' | 'success' | 'error';

/**
 * Hook for creating and deploying multiple script templates concurrently.
 *
 * Takes a database and an array of script template IDs, then provides a callback
 * function that creates each script from its template and deploys it to that space.
 * All creation / deployment operations run concurrently for improved performance.
 */
export const useCreateAndDeployScriptTemplates = (db: Database.Database | undefined, scriptTemplates: Template[]) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const client = useClient();
  const [status, setStatus] = useState<DeploymentStatus>('idle');
  const [error, setError] = useState<Error | undefined>(undefined);

  const handleCreateAndDeployScripts = useCallback(async () => {
    invariant(db);
    setStatus('pending');
    setError(undefined);

    const deploymentResults = await Promise.all(
      scriptTemplates.map(async (template) => {
        const createResult = await invokePromise(ScriptOperation.CreateScript, {
          initialTemplateId: template.id,
        });
        invariant(Obj.instanceOf(Script.Script, createResult.data?.object));
        await invokePromise(SpaceOperation.AddObject, { object: createResult.data.object }, { spaceId: db.spaceId });

        // The editor no longer starts the bundler, so a deploy starts it before it bundles.
        await initializeBundler({ wasmUrl });
        return deployScript({
          db,
          getEdgeHttpClient: () => client.edge.http,
          ownerDid: client.halo.identity.get()?.did,
          script: createResult.data.object,
        });
      }),
    );

    const hasErrors = deploymentResults.some((result) => !result.success);
    setStatus(hasErrors ? 'error' : 'success');
  }, [db, invokePromise, client, scriptTemplates]);

  // TODO(burdon): Return onCreateAndDeployScripts.
  return { handleCreateAndDeployScripts, status, error };
};
