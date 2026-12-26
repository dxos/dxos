//
// Copyright 2026 DXOS.org
//

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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

  // "Select none" also stops bindings that load after it, which may be of targets that were not listed until then.
  const clearedRef = useRef(false);
  const knownRef = useRef<ReadonlySet<string>>(new Set());

  const getStopped = useCallback(
    (bound: ReadonlyMap<string, string | undefined>) =>
      clearedRef.current
        ? [...bound.keys()].filter((id) => !knownRef.current.has(id)).map((id) => [id, false] as const)
        : [],
    [],
  );

  // A target selected before its binding loaded was recorded as new, so the edits are checked again as bindings arrive.
  useEffect(() => {
    const stopped = getStopped(bound);
    knownRef.current = new Set([...knownRef.current, ...bound.keys()]);
    setEdits((edits) => applyChanges(edits, bound, new Map([...stopped, ...edits])));
  }, [bound, getStopped]);

  // A save reads the bindings again, and may find some that have not been passed here yet.
  const getEdits = useCallback(
    (bound: ReadonlyMap<string, string | undefined>): TargetEdits => new Map([...getStopped(bound), ...edits]),
    [edits, getStopped],
  );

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

  const selectAll = useCallback(() => {
    clearedRef.current = false;
    select(targets.map(({ id }) => id));
  }, [select, targets]);

  const selectNone = useCallback(() => {
    clearedRef.current = true;
    // Over the earlier edits, which may stop a target whose binding, and so its row, is gone for now.
    setEdits((edits) => new Map([...edits, ...targets.map(({ id }) => [id, false] as const)]));
  }, [targets]);

  return { getEdits, selected, select, selectAll, selectNone };
};
