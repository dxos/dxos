//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { DXN } from '@dxos/keys';
import { type Confidence } from '@dxos/pipeline-support';
import * as ScriptCapabilities from '@dxos/plugin-script/ScriptCapabilities';
import * as SupportPipelineSkill from '@dxos/plugin-script/SupportPipelineSkill';

import { EntityExtractor, Researcher, Responder } from '../contracts/index.ts';
import { makeEntityExtractor } from '../processors/entities.ts';
import { type ResearchOptions, makeResearcher } from '../processors/research.ts';
import { makeResponder } from '../processors/responder.ts';
import * as SupportCapabilities from './SupportCapabilities.ts';

/** A plugin whose one contribution is a processor for the support pipeline. */
const processorPlugin = (key: string, name: string, provider: SupportCapabilities.AnyProvider) =>
  Plugin.define(Plugin.makeMeta({ key: DXN.make(key), name })).pipe(
    Plugin.addModule({
      id: `${key}.module.processor`,
      provides: [SupportCapabilities.Processor],
      activate: () => Effect.succeed([Capability.contribute(SupportCapabilities.Processor, provider)]),
    }),
    Plugin.make,
  )();

/** Extracts the sender's Person and Organization, matched against the ECHO graph. */
export const EntitiesPlugin = () => {
  const provider: SupportCapabilities.Provider<typeof EntityExtractor.EntityExtractor> = {
    contract: EntityExtractor.EntityExtractor,
    provide: makeEntityExtractor,
  };
  return processorPlugin('org.dxos.stories.support.plugin.entities', 'Support Entities', provider);
};

/** Researches the topics a question mentions in the space's canonical documents. */
export const ResearchPlugin = (options: ResearchOptions = {}) => {
  const provider: SupportCapabilities.Provider<typeof Researcher.Researcher> = {
    contract: Researcher.Researcher,
    provide: (host) => makeResearcher(host, options),
  };
  return processorPlugin('org.dxos.stories.support.plugin.research', 'Support Research', provider);
};

/** Drafts replies to questions the space's documents answer. */
export const ResponderPlugin = (options: Confidence.DecideOptions = {}) => {
  const provider: SupportCapabilities.Provider<typeof Responder.Responder> = {
    contract: Responder.Responder,
    provide: (host) => makeResponder(host, options),
  };
  return processorPlugin('org.dxos.stories.support.plugin.responder', 'Support Responder', provider);
};

/** Lets a script import the support stages, and teaches the agent to build a support pipeline from them. */
export const PipelineSupportPlugin = () => {
  const key = 'org.dxos.stories.support.plugin.pipelineSupport';
  return Plugin.define(Plugin.makeMeta({ key: DXN.make(key), name: 'Support Pipeline Stages' })).pipe(
    Plugin.addModule({
      id: `${key}.module.scripts`,
      provides: [ScriptCapabilities.Modules, AppCapabilities.SkillDefinition],
      activate: () =>
        Effect.succeed([
          Capability.contribute(ScriptCapabilities.Modules, {
            '@dxos/pipeline-support': () => import('@dxos/pipeline-support'),
          }),
          Capability.contribute(AppCapabilities.SkillDefinition, SupportPipelineSkill),
        ]),
    }),
    Plugin.make,
  )();
};
