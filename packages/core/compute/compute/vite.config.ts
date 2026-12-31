//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'FunctionsAiError': 'src/FunctionsAiError.ts',
    'index': 'src/index.ts',
    'AgentIdentity': 'src/AgentIdentity.ts',
    'AiMetering': 'src/AiMetering.ts',
    'Budget': 'src/Budget.ts',
    'Agent': 'src/Agent.ts',
    'Cancellation': 'src/Cancellation.ts',
    'Credential': 'src/Credential.ts',
    'Header': 'src/Header.ts',
    'Hook': 'src/Hook.ts',
    'MachineService': 'src/MachineService.ts',
    'Operation': 'src/Operation.ts',
    'OperationHandlerSet': 'src/OperationHandlerSet.ts',
    'OperationRegistry': 'src/OperationRegistry.ts',
    'Process': 'src/Process.ts',
    'ScriptHost': 'src/ScriptHost.ts',
    'Service': 'src/Service.ts',
    'ServiceBroker': 'src/ServiceBroker.ts',
    'ServiceEndpoint': 'src/ServiceEndpoint.ts',
    'ServiceRegistry': 'src/ServiceRegistry.ts',
    'ServiceStub': 'src/ServiceStub.ts',
    'SqlService': 'src/SqlService.ts',
    'StorageService': 'src/StorageService.ts',
    'Trace': 'src/Trace.ts',
    'trajectory/Reducer': 'src/trajectory/Reducer.ts',
    'trajectory/Trajectory': 'src/trajectory/Trajectory.ts',
    'trajectory/Transcript': 'src/trajectory/Transcript.ts',
    'types/Instructions': 'src/types/Instructions.ts',
    'types/Project': 'src/types/Project.ts',
    'types/Routine': 'src/types/Routine.ts',
    'types/Script': 'src/types/Script.ts',
    'types/Skill': 'src/types/Skill.ts',
    'types/Spec': 'src/types/Spec.ts',
    'types/SpecReview': 'src/types/SpecReview.ts',
    'types/Template': 'src/types/Template.ts',
    'types/Trigger': 'src/types/Trigger.ts',
    'types/TriggerEvent': 'src/types/TriggerEvent.ts',
    'errors': 'src/errors.ts',

    'testing': 'src/testing/index.ts',
  },
  test: { node: true },
});
