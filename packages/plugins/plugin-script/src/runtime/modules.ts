//
// Copyright 2026 DXOS.org
//

import type * as ModuleRunner from './ModuleRunner.ts';

/**
 * The modules a script may import, resolved to the host's own instances: an operation the script
 * builds must be the same `Operation`, `Schema` and `Effect` the runtime reads, which a copy would not be.
 */
export const SCRIPT_MODULES: Readonly<Record<string, ModuleRunner.ModuleLoader>> = {
  'effect': () => import('effect'),
  'effect/ai/LanguageModel': () => import('effect/ai/LanguageModel'),
  'effect/Array': () => import('effect/Array'),
  'effect/Cause': () => import('effect/Cause'),
  'effect/Console': () => import('effect/Console'),
  'effect/Context': () => import('effect/Context'),
  'effect/Data': () => import('effect/Data'),
  'effect/Duration': () => import('effect/Duration'),
  'effect/Effect': () => import('effect/Effect'),
  'effect/Function': () => import('effect/Function'),
  'effect/Layer': () => import('effect/Layer'),
  'effect/Match': () => import('effect/Match'),
  'effect/Option': () => import('effect/Option'),
  'effect/Record': () => import('effect/Record'),
  'effect/Schema': () => import('effect/Schema'),
  'effect/Stream': () => import('effect/Stream'),
  'effect/String': () => import('effect/String'),
  '@dxos/ai': () => import('@dxos/ai'),
  '@dxos/compute/Operation': () => import('@dxos/compute/Operation'),
  '@dxos/compute/ServiceBroker': () => import('@dxos/compute/ServiceBroker'),
  '@dxos/echo': () => import('@dxos/echo'),
  '@dxos/echo-memory': () => import('@dxos/echo-memory'),
  '@dxos/extractor-lib': () => import('@dxos/extractor-lib'),
  '@dxos/keys': () => import('@dxos/keys'),
  '@dxos/link': () => import('@dxos/link'),
  '@dxos/nlp/local': () => import('@dxos/nlp/local'),
  '@dxos/pipeline': () => import('@dxos/pipeline'),
  '@dxos/pipeline-email': () => import('@dxos/pipeline-email'),
  '@dxos/pipeline-rdf': () => import('@dxos/pipeline-rdf'),
  '@dxos/pipeline-transcription/meeting': () => import('@dxos/pipeline-transcription/meeting'),
  '@dxos/types': () => import('@dxos/types'),
};
