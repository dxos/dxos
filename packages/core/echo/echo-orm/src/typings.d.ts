//
// Copyright 2026 DXOS.org
//

// Vite declares `?raw` in `vite/client`, which is not a dependency of this package.
declare module '*.sql?raw' {
  const content: string;
  export default content;
}
