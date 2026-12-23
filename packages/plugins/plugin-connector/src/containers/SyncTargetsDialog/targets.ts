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

/**
 * The complete selection to save. A bound target that the service no longer lists is kept, because the user was
 * not shown it and so did not choose to remove it.
 */
export const resolveTargets = ({
  availableTargets,
  bound,
  edits,
}: {
  availableTargets: readonly ConnectorSpec.RemoteTarget[];
  bound: ReadonlyMap<string, string | undefined>;
  edits: TargetEdits;
}): { externalId: string; name?: string }[] => {
  const available = new Set(availableTargets.map(({ id }) => id));
  return [
    ...availableTargets
      .filter(({ id }) => edits.get(id) ?? bound.has(id))
      .map(({ id, name }) => ({ externalId: id, name })),
    ...[...bound].filter(([id]) => !available.has(id)).map(([externalId, name]) => ({ externalId, name })),
  ];
};
