//
// Copyright 2026 DXOS.org
//

/** A value as a script's reader sees it: a string as itself, anything else as indented JSON. */
export const formatValue = (value: unknown): string => {
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
};
