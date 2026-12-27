//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SettingsOperation from '@dxos/app-toolkit/SettingsOperation';
import * as AgentSkill from '@dxos/assistant-toolkit/AgentSkill';
import * as AlarmSkill from '@dxos/assistant-toolkit/AlarmSkill';
import * as AutomationSkill from '@dxos/assistant-toolkit/AutomationSkill';
import * as BrowserSkill from '@dxos/assistant-toolkit/BrowserSkill';
import * as ChatContextSkill from '@dxos/assistant-toolkit/ChatContextSkill';
import * as DelegationSkill from '@dxos/assistant-toolkit/DelegationSkill';
import * as DelegationStrategy from '@dxos/assistant-toolkit/DelegationStrategy';
import * as PlanningSkill from '@dxos/assistant-toolkit/PlanningSkill';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as WebSearchSkill from '@dxos/assistant-toolkit/WebSearchSkill';
import * as Hook from '@dxos/compute/Hook';
import * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';
import * as DatabaseSkill from '@dxos/plugin-space/DatabaseSkill';

import { AssistantSkill, PluginManagerSkill, RepositorySkill, TurnReviewSkill } from '#skills';

import { AssistantNamespace } from '../namespace.ts';

const skillDefinition = Effect.fnUntraced(function* () {
  const manager = yield* Plugin.Service;
  // The plugin-manager tools resolve to handlers the registry plugin contributes, and only an
  // extensible host has one: the curated production and mobile sets ship a fixed plugin list, where
  // the skill would advertise verbs that cannot run.
  // Not `RegistryPlugin.meta`: importing the registry's plugin definition pulls its UI modules into the EDGE bundle.
  const registryPresent = SettingsOperation.isPluginRegistryAvailable(
    manager.getPlugins().map((plugin) => plugin.meta.profile.key),
  );

  return [
    Capability.contributeAll(AppCapabilities.SkillDefinition, [
      AssistantSkill,
      ...(registryPresent ? [PluginManagerSkill] : []),
      BrowserSkill,
      DatabaseSkill,
      ChatContextSkill,
      WebSearchSkill,
      AgentSkill,
      PlanningSkill,
      AutomationSkill,
      SkillManagerSkill,
      DelegationSkill,
      AlarmSkill,
      RepositorySkill,
      TurnReviewSkill,
    ]),
    Capability.contributeAll(
      AppCapabilities.HookDefinition,
      Hook.forPlugin(AssistantNamespace.key, [...PlanningSkill.hooks, ...TurnReviewSkill.hooks]),
    ),

    // Run the conversational agent as a supervisor: delegate in-progress plan tasks to sub-agents
    // and fold their results back into the conversation (consumed by the AgentService provider).
    Capability.contribute(RoutineCapabilities.AgentDelegationStrategy, DelegationStrategy.make()),
  ];
});

export default skillDefinition;
