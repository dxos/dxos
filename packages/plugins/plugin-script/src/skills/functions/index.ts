//
// Copyright 2025 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import {
  AutomateScript,
  ConvertToPipeline,
  Create,
  CreatePipeline,
  Delete,
  Deploy,
  DeployPipeline,
  InspectInvocations,
  InstallFunction,
  Invoke,
  QueryDeployedFunctions,
  Read,
  RunScript,
  TestPipeline,
  Update,
  WriteScript,
} from './definitions.ts';

export * from './definitions.ts';

export const ScriptHandlers = OperationHandlerSet.lazy([
  WriteScript.pipe(Operation.lazyHandler(() => import('./write.ts'))),
  RunScript.pipe(Operation.lazyHandler(() => import('./run.ts'))),
  AutomateScript.pipe(Operation.lazyHandler(() => import('./automate.ts'))),
  CreatePipeline.pipe(Operation.lazyHandler(() => import('./create-pipeline.ts'))),
  ConvertToPipeline.pipe(Operation.lazyHandler(() => import('./convert-to-pipeline.ts'))),
  TestPipeline.pipe(Operation.lazyHandler(() => import('./test-pipeline.ts'))),
  DeployPipeline.pipe(Operation.lazyHandler(() => import('./deploy-pipeline.ts'))),
  Create.pipe(Operation.lazyHandler(() => import('./create.ts'))),
  Read.pipe(Operation.lazyHandler(() => import('./read.ts'))),
  Update.pipe(Operation.lazyHandler(() => import('./update.ts'))),
  Delete.pipe(Operation.lazyHandler(() => import('./delete.ts'))),
  Deploy.pipe(Operation.lazyHandler(() => import('./deploy.ts'))),
  Invoke.pipe(Operation.lazyHandler(() => import('./invoke.ts'))),
  InspectInvocations.pipe(Operation.lazyHandler(() => import('./inspect-invocations.ts'))),
  QueryDeployedFunctions.pipe(Operation.lazyHandler(() => import('./query-deployed-functions.ts'))),
  InstallFunction.pipe(Operation.lazyHandler(() => import('./install-function.ts'))),
]);
