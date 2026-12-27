//
// Copyright 2026 DXOS.org
//

import { useState } from 'react';

/**
 * Whether the host controls a value: true from the first time it passes one. A host that then passes `undefined` is
 * clearing the value, not handing control back.
 */
export const useIsControlled = (value: unknown): boolean => {
  const [controlled, setControlled] = useState(value !== undefined);
  if (value !== undefined && !controlled) {
    setControlled(true);
  }

  return controlled || value !== undefined;
};
