//
// Copyright 2026 DXOS.org
//

import { useEffect, useState } from 'react';

/** Milliseconds since `start`, ticking while `running`, so a running script's duration moves. */
export const useElapsed = (start: number, running: boolean, interval = 200): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [running, interval]);
  return now - start;
};

/** A ref whose element is scrolled into view whenever `dependency` changes, so a growing log follows its tail. */
export const useFollowTail = <T extends HTMLElement>(dependency: unknown) => {
  const [element, setElement] = useState<T | null>(null);
  useEffect(() => {
    element?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [element, dependency]);
  return setElement;
};
