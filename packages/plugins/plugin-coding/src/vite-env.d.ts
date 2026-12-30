/// <reference types="vite/client" />

//
// Copyright 2026 DXOS.org
//

declare module '*.sh?raw' {
  const content: string;
  export default content;
}

declare module '*.mdl?raw' {
  const content: string;
  export default content;
}
