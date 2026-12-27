//
// Copyright 2026 DXOS.org
//

import type * as Operation from '@dxos/compute/Operation';

const InMemoryTypeId: unique symbol = Symbol.for('@dxos/compute-runtime/InMemoryProcess');

type InMemory = { readonly [InMemoryTypeId]: true };

/**
 * Brands a definition this runtime builds around something that is not a durable operation, so the manager keeps its
 * processes out of the durable store: a restart loses what such a process needs to resume.
 */
export const markInMemory = <Def extends Operation.Durable.Any>(definition: Def): Def & InMemory =>
  Object.assign(definition, { [InMemoryTypeId]: true as const });

/** Whether the manager keeps processes of this definition in memory only; see {@link markInMemory}. */
export const isInMemory = (definition: Operation.Durable.Any): boolean => InMemoryTypeId in definition;
