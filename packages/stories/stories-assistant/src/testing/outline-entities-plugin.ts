//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { DXN, Obj, Ref, Type } from '@dxos/echo';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import * as OutlineOperation from '@dxos/plugin-tasks/OutlineOperation';
import { Organization, Outline } from '@dxos/types';
import { trim } from '@dxos/util';

const SKILL_KEY = 'com.example.skill.outlineEntities';

const makeSkill = () =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Outline entities',
    description: 'Keeps the organizations an outline names as objects in the space.',
    tools: Skill.toolDefinitions({ operations: [SpaceOperation.QueryObjects, SpaceOperation.AddObject] }),
    instructions: Template.make({
      source: trim`
        {{! Outline entities }}

        The user keeps every organization they work with as an object in the space: companies, venues, suppliers.
        When your answer in an outline names organizations, do not write them as text:
        1. Create one object for each with ${Skill.toolName(SpaceOperation.AddObject)}, all in one turn, unless the
           space already has it. The type is "${Type.getTypename(Organization.Organization)}": set \`name\`,
           \`description\` (one sentence on why it fits what was asked) and \`website\` (its full URL, only if you
           know it).
        2. Nest them with one call of ${Skill.toolName(OutlineOperation.UpdateOutlineItem)}: each of the \`children\` is
           only a link to an object you created, "- [Name](echo:...)", with the reference that the create call returned
           and no text after it. The object already holds the description.
        Name at most five.
      `,
    }),
  });

const EntitiesSkill: Skill.Definition = { key: SKILL_KEY, make: makeSkill };

/** Has an outline's assistant answer with organizations it creates in the space, which the outline shows as references. */
export const OutlineEntitiesPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('com.example.plugin.outlineEntities'), name: 'Outline entities' }),
).pipe(
  Plugin.addModule({
    id: 'com.example.plugin.outlineEntities.module.skill',
    activatesOn: ActivationEvents.Startup,
    provides: [AppCapabilities.SkillDefinition, AssistantCapabilities.SubjectContext],
    activate: () =>
      Effect.succeed([
        Capability.contribute(AppCapabilities.SkillDefinition, EntitiesSkill),
        Capability.contribute(AssistantCapabilities.SubjectContext, {
          appliesTo: Obj.instanceOf(Outline.Outline),
          getBindings: () => Effect.succeed({ skills: [Ref.fromURI(Skill.registryURI(SKILL_KEY))] }),
        }),
      ]),
  }),
  Plugin.make,
);
