//
// Copyright 2021 DXOS.org
//

import { type RefObject, useEffect, useRef, useState } from 'react';

/**
 * Extension of useRef that contains computed values based on dependencies.
 * E.g., to use in callbacks where the state value is stale.
 * @param initialValue
 * @param deps
 */
// TODO(burdon): Remove.
export const useDynamicRef = <V>(initialValue: () => V, deps: any[]): RefObject<V> => {
  const [, setValue] = useState<V>(initialValue);
  const ref = useRef<V>(initialValue());
  useEffect(() => {
    ref.current = initialValue();
    // Must update state to trigger render cycle.
    setValue(ref.current);
  }, deps);

  return ref;
};
