//
// Copyright 2025 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import { Context } from '@dxos/context';
import { Entity } from '@dxos/echo';
import { type EdgeHttpClient } from '@dxos/edge-client';
import { FunctionsServiceClient, incrementSemverPatch } from '@dxos/edge-compute';
import { bundleFunction } from '@dxos/edge-compute/bundler';
import { log } from '@dxos/log';
import { FunctionRuntimeKind } from '@dxos/protocols';

import { Script } from '#types';

type DeployScriptProps = {
  script: Script.Script;
  /** Identity-bound EDGE HTTP client, read inside the deploy so a missing EDGE URL fails it rather than throwing. */
  getEdgeHttpClient: () => EdgeHttpClient;
  /** Owner identity DID (`did:halo:…`); deployment fails without one. */
  ownerDid?: string;
};

type DeployScriptResult = { success: boolean; error?: Error; functionId?: string };

/**
 * Bundles the script's source, uploads it to EDGE, and records the deployment on the script itself:
 * the bundle's key and schemas, the function id, and a cleared `changed` flag.
 */
export const deployScript = async ({
  script,
  getEdgeHttpClient,
  ownerDid,
}: DeployScriptProps): Promise<DeployScriptResult> => {
  const text = Script.getText(script);
  if (!text) {
    return { success: false, error: new Error('Script source not available.') };
  }
  if (!ownerDid) {
    return { success: false, error: new Error('Identity not available.') };
  }

  try {
    const buildResult = await bundleFunction({ source: text.content });
    if ('error' in buildResult) {
      throw buildResult.error || new Error('Bundle creation failed');
    }

    const existingFunctionId = Script.getFunctionId(script);
    const functionsServiceClient = new FunctionsServiceClient(getEdgeHttpClient());
    const deployed = await functionsServiceClient.deploy(Context.default(), {
      ownerUri: ownerDid,
      version: existingFunctionId ? incrementSemverPatch(Entity.getMeta(script).version ?? '0.0.0') : '0.0.1',
      functionId: existingFunctionId,
      entryPoint: buildResult.entryPoint,
      assets: buildResult.assets,
      runtime: FunctionRuntimeKind.enums.WORKER_LOADER,
    });

    // The user named and described the script; the bundle's own name and description do not replace them.
    const { name, description } = script;
    Operation.setFrom(script, deployed);
    Entity.update(script, (script) => {
      script.name = name ?? script.name;
      script.description = description ?? script.description;
    });
    Script.setChanged(script, false);

    return { success: true, functionId: Script.getFunctionId(script) };
  } catch (err: any) {
    log.catch(err);
    return { success: false, error: err };
  }
};
