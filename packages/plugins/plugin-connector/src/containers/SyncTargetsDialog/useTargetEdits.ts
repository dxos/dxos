//
// Copyright 2026 DXOS.org
//

import { useCallback, useEffect, useMemo, useState } from 'react';

import { type ConnectorSpec } from '#types';

import { type TargetEdits, applyChanges } from './targets.ts';

/**
 * The user's selection of targets. Only the changes are held, over the bound targets as they are now: the query
 * behind `bound` is empty until it loads, so a copy of its first result would read as "nothing is bound".
 */
export const useTargetEdits = (
  targets: readonly ConnectorSpec.RemoteTarget[],
  bound: ReadonlyMap<string, string | undefined>,
) => {
  const [edits, setEdits] = useState<TargetEdits>(new Map());

  // A target selected before its binding loaded was recorded as new, so the edits are checked again as bindings arrive.
  useEffect(() => setEdits((edits) => applyChanges(edits, bound, edits)), [bound]);

  const selected = useMemo(
    () => targets.filter(({ id }) => edits.get(id) ?? bound.has(id)).map(({ id }) => id),
    [targets, edits, bound],
  );

  const select = useCallback(
    (ids: readonly string[]) => {
      const changed = targets.filter(({ id }) => ids.includes(id) !== selected.includes(id));
      setEdits((edits) => applyChanges(edits, bound, new Map(changed.map(({ id }) => [id, ids.includes(id)]))));
    },
    [targets, selected, bound],
  );

  const selectAll = useCallback(() => select(targets.map(({ id }) => id)), [select, targets]);

  // Recorded for every target, not just the selected ones, so that it also covers bindings that have not loaded.
  const selectNone = useCallback(() => setEdits(new Map(targets.map(({ id }) => [id, false]))), [targets]);

  return { edits, selected, select, selectAll, selectNone };
};
