//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Routine from '@dxos/compute/Routine';
import * as Skill from '@dxos/compute/Skill';

import { RoutineCard } from '#components';
import {
  RoutineArticle,
  RoutinePipelineCompanion,
  RoutineSettings,
  RoutineTraceCompanion,
  SkillArticle,
} from '#containers';

import { RoutineNamespace } from '../namespace.ts';
import { PIPELINE_COMPANION } from '../paths.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'spaceSettingsAutomation',
        filter: AppSurface.literal(AppSurface.Article, `${RoutineNamespace.key}.space-settings-automation`),
        component: RoutineSettings,
      }),
      Surface.create({
        id: 'automation.article',
        filter: AppSurface.object(AppSurface.Article, Routine.Routine),
        component: RoutineArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'routine.card',
        filter: AppSurface.object(AppSurface.CardContent, Routine.Routine),
        component: RoutineCard,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'routine.runs',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'runs'),
          AppSurface.companion(AppSurface.Article, Routine.Routine),
        ),
        component: RoutineTraceCompanion,
        props: ({ role, data: { companionTo } }) => ({ role, subject: companionTo }),
      }),
      Surface.create({
        id: 'routine.pipeline',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, PIPELINE_COMPANION),
          AppSurface.companion(AppSurface.Article, Routine.Routine),
        ),
        component: RoutinePipelineCompanion,
        props: ({ role, data: { companionTo } }) => ({ role, subject: companionTo }),
      }),
      Surface.create({
        id: 'skill',
        filter: AppSurface.object(AppSurface.Article, Skill.Skill),
        component: SkillArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
    ]),
  ),
);
