//
// Copyright 2026 DXOS.org
//

import type * as ModuleRunner from './ModuleRunner.ts';

/**
 * The modules a script may import, resolved to the host's own instances: an operation the script
 * builds must be the same `Operation`, `Schema` and `Effect` the runtime reads, which a copy would not be.
 * `@dxos/echo` is the one exception, wrapped so `Database.resolve` also finds operations (see `echo.ts`).
 */
export const SCRIPT_MODULES: Readonly<Record<string, ModuleRunner.ModuleLoader>> = {
  'effect': () => import('effect'),
  'effect/Array': () => import('effect/Array'),
  'effect/Console': () => import('effect/Console'),
  'effect/Data': () => import('effect/Data'),
  'effect/Duration': () => import('effect/Duration'),
  'effect/Effect': () => import('effect/Effect'),
  'effect/Function': () => import('effect/Function'),
  'effect/Match': () => import('effect/Match'),
  'effect/Option': () => import('effect/Option'),
  'effect/Record': () => import('effect/Record'),
  'effect/Schema': () => import('effect/Schema'),
  'effect/String': () => import('effect/String'),
  '@dxos/compute/Operation': () => import('@dxos/compute/Operation'),
  '@dxos/echo': () => import('./echo.ts').then((echo) => echo.make()),
  '@dxos/keys': () => import('@dxos/keys'),
  '@dxos/types': () => import('@dxos/types'),
};
