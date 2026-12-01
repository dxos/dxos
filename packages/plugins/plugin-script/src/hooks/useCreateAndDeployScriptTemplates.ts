//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as DefaultParent from '@dxos/app-toolkit/DefaultParent';
import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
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
  const client = useClient();
  const [status, setStatus] = useState<DeploymentStatus>('idle');
  const [error, setError] = useState<Error | undefined>(undefined);

  // A script is an operation, not an object, so it is filed with `DefaultParent` rather than `AddObject`.
  const createScript = Hooks.useSpaceCallback(db?.spaceId, [Database.Service], (template: Template) =>
    Effect.gen(function* () {
      const { object } = yield* Operation.invoke(ScriptOperation.CreateScript, { initialTemplateId: template.id });
      yield* DefaultParent.add({ object });
      return object;
    }),
  );

  const handleCreateAndDeployScripts = useCallback(async () => {
    invariant(db);
    setStatus('pending');
    setError(undefined);

    const deploymentResults = await Promise.all(
      scriptTemplates.map(async (template) =>
        deployScript({
          script: await createScript(template),
          getEdgeHttpClient: () => client.edge.http,
          ownerDid: client.halo.identity.get()?.did,
        }),
      ),
    );

    const hasErrors = deploymentResults.some((result) => !result.success);
    setStatus(hasErrors ? 'error' : 'success');
  }, [db, createScript, client, scriptTemplates]);

  // TODO(burdon): Return onCreateAndDeployScripts.
  return { handleCreateAndDeployScripts, status, error };
};
