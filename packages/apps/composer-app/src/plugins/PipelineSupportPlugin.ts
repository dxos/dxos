//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { DXN } from '@dxos/keys';
import * as ScriptCapabilities from '@dxos/plugin-script/ScriptCapabilities';
import * as SupportPipelineSkill from '@dxos/plugin-script/SupportPipelineSkill';

const KEY = 'org.dxos.plugin.pipelineSupport';

export const meta = Plugin.makeMeta({
  key: DXN.make(KEY),
  name: 'Support pipeline stages',
  description: "Lets scripts build a support inbox's pipeline from the stages of @dxos/pipeline-support.",
});

/**
 * Lives in the app because the support stages are a private package, which the published script plugin cannot
 * depend on: the app adds them to the script modules and contributes the agent's skill for them.
 */
export const make = () =>
  Plugin.define(meta).pipe(
    Plugin.addModule({
      id: `${KEY}.module.scripts`,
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
