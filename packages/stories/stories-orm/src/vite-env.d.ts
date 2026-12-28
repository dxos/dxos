//
// Copyright 2026 DXOS.org
//

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** An OpenAlex API key for the live stories; absent ⇒ OpenAlex is asked without one. */
  readonly VITE_OPENALEX_API_KEY: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
