//
// Copyright 2025 DXOS.org
//

import { useCallback, useMemo } from 'react';

import { getUserFunctionIdInMetadata } from '@dxos/compute-runtime';
import { type InvocationSpan } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import { type Database, Entity, Filter, type Obj } from '@dxos/echo';
import { type URI } from '@dxos/keys';
import { useQuery } from '@dxos/react-client/echo';

import { getUuidFromDXN } from './utils.ts';

/**
 * Maps invocation target identifiers to readable script names.
 */
export const useFunctionNameResolver = ({ db }: { db?: Database.Database }) => {
  const functions = useQuery(db, Filter.type(Operation.Definition));

  return useCallback(
    (invocationTargetId: URI.URI | undefined) => {
      if (!invocationTargetId) {
        return undefined;
      }
      const uuidPart = getUuidFromDXN(invocationTargetId);

      const matchingFunction = functions.find((fn) => getUserFunctionIdInMetadata(Entity.getMeta(fn)) === uuidPart);
      return matchingFunction?.name;
    },
    [functions],
  );
};

/** The EDGE function ids a script definition is deployed as: the one it holds, when it holds one. */
export const useInvocationTargetsForScript = (target: Entity.Unknown | undefined) =>
  useMemo(() => {
    if (!Operation.isScript(target)) {
      return undefined;
    }
    return new Set([target.meta.deployedId]);
  }, [target]);

// TODO(dmaretskyi): Per-invocation trace event feeds are deprecated and no
// longer functional; this hook returns an empty span list until a replacement
// tracing data structure lands.
export const useInvocationSpans = (_args: { feedDXN?: URI.URI; target?: Obj.Unknown }): InvocationSpan[] => [];
