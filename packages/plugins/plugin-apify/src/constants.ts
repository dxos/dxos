//
// Copyright 2026 DXOS.org
//

/** The registry's id: the `host` of every listing and the prefix of every key. */
export const REGISTRY_ID = 'apify.com';

/** The `AccessToken.source` an Apify access token is stored under in a space. */
export const APIFY_SOURCE = 'apify.com';

export const APIFY_API_URL = 'https://api.apify.com/v2';

/** The store's largest page. */
export const PAGE_SIZE = 100;

/** How long a store page may take. */
export const STORE_TIMEOUT = '20 seconds';

/** How long a run may take: Apify holds a synchronous run open for at most five minutes. */
export const RUN_TIMEOUT = '310 seconds';

/** Longest description a listing carries. */
export const MAX_DESCRIPTION = 500;

/** The one method of every actor's listing. */
export const RUN_METHOD = 'run';
