//
// Copyright 2026 DXOS.org
//

/** Drop the package prefix from a typename for display: `org.dxos.type.Person` → `Person`. */
export const shortTypename = (typename: string): string => {
  const last = typename.split('.').pop() ?? typename;
  return last.charAt(0).toUpperCase() + last.slice(1);
};
