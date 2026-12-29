//
// Copyright 2024 DXOS.org
//

import * as Schema from 'effect/Schema';

import { assertArgument, invariant } from '@dxos/invariant';
import { EFK, EID, EntityId } from '@dxos/keys';
import { assumeType } from '@dxos/util';

import { SelfURIId } from '../common/types/model-symbols.ts';
import type { InternalObjectProps } from './model.ts';

/** How an entity is named: an `echo:` id, or the address of a row of a mounted source. */
export type EntityAddress = EID.EID | EFK.EFK;

/** A prefix test, as `EID.isEID` and `EFK.isEFK` are. */
export const isEntityAddress = (value: unknown): value is EntityAddress => EID.isEID(value) || EFK.isEFK(value);

/**
 * Returns the address of an object.
 *
 * @internal
 */
export const getObjectEchoUri = (object: any): EntityAddress | undefined => {
  invariant(!Schema.isSchema(object), 'schema not allowed in this function');
  assertArgument(typeof object === 'object' && object != null, 'object', 'expected object');
  assumeType<InternalObjectProps>(object);

  const address = object[SelfURIId];
  if (address) {
    invariant(isEntityAddress(address), 'Invalid object model: invalid self dxn');
    return EFK.isEFK(address) ? EFK.parse(address) : EID.parse(address);
  }

  if (!EntityId.isValid(object.id)) {
    throw new TypeError('Object id is not valid.');
  }

  return EID.make({ entityId: object.id });
};
