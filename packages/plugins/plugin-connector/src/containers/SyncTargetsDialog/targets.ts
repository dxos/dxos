//
// Copyright 2026 DXOS.org
//

import { type Connection, type Cursor } from '@dxos/link';

import { type ConnectorSpec } from '#types';

import * as Binding from '../../Binding.ts';

/** What the user changed, by target id: true to sync the target, false to stop. */
export type TargetEdits = ReadonlyMap<string, boolean>;

/** Remote targets that the connection syncs now, by id, with the label recorded for each. */
export const getBoundTargets = (
  cursors: readonly Cursor.Cursor[],
  connection: Connection.Connection,
): ReadonlyMap<string, string | undefined> =>
  new Map(
    cursors.flatMap((cursor) =>
      Binding.isForConnection(cursor, connection) && cursor.spec.externalId
        ? [[cursor.spec.externalId, cursor.spec.label] as const]
        : [],
    ),
  );

/** Bound targets that the service does not list, so that the user can still see and stop them. */
export const getUnlistedTargets = (
  availableTargets: readonly ConnectorSpec.RemoteTarget[],
  bound: ReadonlyMap<string, string | undefined>,
): ConnectorSpec.RemoteTarget[] => {
  const available = new Set(availableTargets.map(({ id }) => id));
  return [...bound].filter(([id]) => !available.has(id)).map(([id, name]) => ({ id, name: name ?? id }));
};

/**
 * The complete selection to save. A target that is already bound is only kept, so that saving never brings back
 * a binding that was removed in the meantime.
 */
export const resolveTargets = ({
  availableTargets,
  bound,
  edits,
}: {
  availableTargets: readonly ConnectorSpec.RemoteTarget[];
  bound: ReadonlyMap<string, string | undefined>;
  edits: TargetEdits;
}): { externalId: string; name?: string; keep?: boolean }[] =>
  [...availableTargets, ...getUnlistedTargets(availableTargets, bound)]
    .filter(({ id }) => edits.get(id) ?? bound.has(id))
    .map(({ id, name }) => ({ externalId: id, name, ...(bound.has(id) && { keep: true }) }));
