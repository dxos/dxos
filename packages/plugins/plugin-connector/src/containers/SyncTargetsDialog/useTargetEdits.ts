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

  // A target selected before its binding loaded was recorded as new, so the edits are checked again as bindings arrive.
  useEffect(() => {
    const arrived = [...bound.keys()].filter((id) => !knownRef.current.has(id));
    knownRef.current = new Set([...knownRef.current, ...arrived]);
    const stopped = clearedRef.current ? arrived.map((id) => [id, false] as const) : [];
    setEdits((edits) => applyChanges(edits, bound, new Map([...stopped, ...edits])));
  }, [bound]);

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
    setEdits(new Map(targets.map(({ id }) => [id, false])));
  }, [targets]);

  return { edits, selected, select, selectAll, selectNone };
};
