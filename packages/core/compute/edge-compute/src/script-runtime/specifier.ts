//
// Copyright 2026 DXOS.org
//

/** Splits a module specifier into its package name and subpath (`''` for the package root). */
export const splitSpecifier = (specifier: string): { name: string; subpath: string } => {
  const parts = specifier.split('/');
  const nameLength = specifier.startsWith('@') ? 2 : 1;
  return { name: parts.slice(0, nameLength).join('/'), subpath: parts.slice(nameLength).join('/') };
};
