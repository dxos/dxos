//
// Copyright 2026 DXOS.org
//

import { type Connection, type Cursor } from '@dxos/link';

import { type ConnectorSpec } from '#types';

import * as Binding from '../../Binding.ts';

/** What the user changed, by target id: true to sync the target, false to stop. */
export type TargetEdits = ReadonlyMap<string, boolean>;

/**
 * Adds changes to the edits. Selecting a target that is already bound is no change, and drops an earlier one: as an
 * edit, it would bind the target anew if its binding were removed before the save.
 */
export const applyChanges = (
  edits: TargetEdits,
  bound: ReadonlyMap<string, string | undefined>,
  changes: TargetEdits,
): TargetEdits => {
  const next = new Map(edits);
  for (const [id, selected] of changes) {
    if (selected && bound.has(id)) {
      next.delete(id);
    } else {
      next.set(id, selected);
    }
  }
  return next;
};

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
 * The selection to save: every target but those the user stopped, because the coordinator removes a binding that is
 * left out. Only a target that the user added creates a binding; the rest are kept as they are, so that saving neither
 * brings back nor removes a binding that changed in the meantime.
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
    .filter(({ id }) => edits.get(id) !== false)
    .map(({ id, name }) => ({ externalId: id, name, ...((bound.has(id) || !edits.has(id)) && { keep: true }) }));
