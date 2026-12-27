//
// Copyright 2026 DXOS.org
//

import { useEffect, useState } from 'react';

const DEFAULT_INTERVAL = 1_000;

/**
 * The current time (epoch ms), re-read every `interval` ms while `active` and frozen otherwise, so a
 * view with nothing running holds no timer.
 */
export const useNow = (active: boolean, interval = DEFAULT_INTERVAL): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) {
      return;
    }
    // The value frozen while inactive is stale by however long nothing ran.
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [active, interval]);
  return now;
};
