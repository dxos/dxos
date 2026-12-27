//
// Copyright 2026 DXOS.org
//

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `<keyId>:<keySecret>` for the Higgsfield stories; absent ⇒ no credential seeded. */
  readonly VITE_HIGGSFIELD_CREDENTIALS: string | undefined;
  /** A Cloudflare API token for the service-discovery stories' video generator; absent ⇒ the generator is refused. */
  readonly VITE_CLOUDFLARE_API_TOKEN: string | undefined;
  /** An Apify API token for the service-discovery stories' scraper run; absent ⇒ the run fails asking for one. */
  readonly VITE_APIFY_TOKEN: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
