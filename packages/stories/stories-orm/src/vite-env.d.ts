//
// Copyright 2026 DXOS.org
//

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** An OpenAlex API key (1Password `eng-ops`, item `org.openalex`) for the live stories; absent ⇒ OpenAlex is asked without one. */
  readonly VITE_OPENALEX_API_KEY: string | undefined;
  /** A GitHub token for the live story; absent ⇒ the story asks for one. Vite inlines it, so never set it for a published build. */
  readonly VITE_GITHUB_TOKEN: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
