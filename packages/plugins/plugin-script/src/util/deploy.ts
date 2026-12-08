//
// Copyright 2025 DXOS.org
//

import { getUserFunctionIdInMetadata } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Context } from '@dxos/context';
import { type Database, Obj, Ref } from '@dxos/echo';
import { type EdgeHttpClient } from '@dxos/edge-client';
import { FunctionsServiceClient, incrementSemverPatch } from '@dxos/edge-compute';
import { bundleFunction, getScriptRuntimeUrl, makeDatabaseDxnResolver } from '@dxos/edge-compute/bundler';
import { log } from '@dxos/log';
import { FunctionRuntimeKind } from '@dxos/protocols';

export const isScriptDeployed = ({ script, fn }: { script: Script.Script; fn: any }): boolean => {
  const existingFunctionId = fn && getUserFunctionIdInMetadata(Obj.getMeta(fn));
  return Boolean(existingFunctionId) && !script.changed;
};

type DeployScriptProps = {
  script: Script.Script;
  /** Identity-bound EDGE HTTP client, read inside the deploy so a missing EDGE URL fails it rather than throwing. */
  getEdgeHttpClient: () => EdgeHttpClient;
  /** Owner identity DID (`did:halo:…`); deployment fails without one. */
  ownerDid?: string;
  db: Database.Database;
  fn?: Operation.PersistentOperation;
  existingFunctionId?: string;
};

type DeployScriptResult = { success: boolean; error?: Error; functionId?: string };

/**
 * Deploy a script to a space, handling bundling and uploading to the FaaS infrastructure.
 */
export const deployScript = async ({
  script,
  getEdgeHttpClient,
  ownerDid,
  db,
  fn,
  existingFunctionId,
}: DeployScriptProps): Promise<DeployScriptResult> => {
  const validationError = validateDeployInputs(script, db);
  if (validationError) {
    return { success: false, error: validationError };
  }

  if (!ownerDid) {
    return { success: false, error: new Error('Identity not available.') };
  }

  try {
    // The runtime comes from the EDGE the function deploys to, so the bundle matches the packages that EDGE runs.
    const edgeHttpClient = getEdgeHttpClient();
    const buildResult = await bundleFunction({
      source: script.source!.target!.content,
      runtimeUrl: getScriptRuntimeUrl(edgeHttpClient.baseUrl),
      resolveDxn: makeDatabaseDxnResolver(db),
    });
    if ('error' in buildResult) {
      throw buildResult.error || new Error('Bundle creation failed');
    }

    const functionsServiceClient = new FunctionsServiceClient(edgeHttpClient);
    const newFunction = await functionsServiceClient.deploy(Context.default(), {
      ownerUri: ownerDid,
      version: fn ? incrementSemverPatch(Obj.getMeta(fn).version ?? '0.0.0') : '0.0.1',
      functionId: existingFunctionId,
      entryPoint: buildResult.entryPoint,
      assets: buildResult.assets,
      runtime: FunctionRuntimeKind.enums.WORKER_LOADER,
    });

    const storedFunction = createOrUpdateFunction(db, fn, script, newFunction);
    Obj.update(script, (script) => {
      script.changed = false;
    });

    return { success: true, functionId: getUserFunctionIdInMetadata(Obj.getMeta(storedFunction)) };
  } catch (err: any) {
    log.catch(err);
    return { success: false, error: err };
  }
};

/**
 * Validate inputs for script deployment.
 */
const validateDeployInputs = (script: Script.Script, db: Database.Database): Error | null => {
  if (!script.source || !db) {
    return new Error('Script source or database not available');
  }
  return null;
};

const createOrUpdateFunction = (
  db: Database.Database,
  fn: Operation.PersistentOperation | undefined,
  script: Script.Script,
  newFunction: Operation.PersistentOperation,
): Operation.PersistentOperation => {
  if (fn) {
    Operation.setFrom(fn, newFunction);
    return fn;
  } else {
    Obj.update(newFunction, (newFunction) => {
      newFunction.source = Ref.make(script);
    });
    return db.add(newFunction);
  }
};
