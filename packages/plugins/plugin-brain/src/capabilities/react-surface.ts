//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';

import { FactsCompanion, MemoryArticle, PipelineCompanion } from '#containers';
import { BrainSurface } from '#types';

import {
  FACTS_COMPANION_VARIANT,
  MEMORY_COMPANION_ID,
  MEMORY_SECTION_TYPE,
  PIPELINE_COMPANION_ID,
  PIPELINE_COMPANION_VARIANT,
} from '../constants.ts';

/** React surfaces contributed by plugin-brain: the per-space facts panel and the memory view under space settings. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'brain.facts',
        filter: Surface.makeFilter(BrainSurface.Facts),
        component: FactsCompanion,
      }),
      // Beside a chat or an email: the facts read from it. Beside a document: the facts of the document's space.
      Surface.create({
        id: 'brain.facts.companion',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, FACTS_COMPANION_VARIANT),
          AppSurface.companion(AppSurface.Article, Obj.isObject),
        ),
        component: FactsCompanion,
        props: ({ data: { companionTo, attendableId } }) => ({ companionTo, attendableId }),
      }),
      Surface.create({
        id: 'brain.memory',
        filter: AppSurface.literal(AppSurface.Article, MEMORY_SECTION_TYPE),
        component: MemoryArticle,
      }),
      Surface.create({
        id: 'brain.memory.companion',
        filter: Surface.makeFilter(AppSurface.deckCompanion(MEMORY_COMPANION_ID)),
        component: MemoryArticle,
      }),
      Surface.create({
        id: 'brain.pipeline.companion',
        filter: Surface.makeFilter(AppSurface.deckCompanion(PIPELINE_COMPANION_ID)),
        component: PipelineCompanion,
      }),
      Surface.create({
        id: 'brain.pipeline.chat',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, PIPELINE_COMPANION_VARIANT),
          AppSurface.companion(AppSurface.Article, Obj.isObject),
        ),
        component: PipelineCompanion,
        props: ({ data: { companionTo } }) => ({ companionTo }),
      }),
    ]),
  ),
);
