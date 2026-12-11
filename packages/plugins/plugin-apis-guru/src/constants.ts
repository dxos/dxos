//
// Copyright 2026 DXOS.org
//

/** The registry's id: the `host` of every listing and the prefix of every key. */
export const REGISTRY_ID = 'apis.guru';

/** Every API in the directory with its preferred version, about 9 MB; read once per registry. */
export const LIST_URL = 'https://api.apis.guru/v2/list.json';

/** How long one API definition may take to arrive before its search hit is dropped. */
export const SPEC_TIMEOUT = '8 seconds';

/** How long the directory may take to arrive. */
export const LIST_TIMEOUT = '60 seconds';

/** How long an API call may take. */
export const CALL_TIMEOUT = '30 seconds';

/** Definitions kept per registry, so a resolve after a search does not fetch the definition again. */
export const SPEC_CACHE_SIZE = 64;

/** Operations described in a listing's metadata; an API with more still lists every method. */
export const MAX_DESCRIBED_OPERATIONS = 100;

/** Longest description a listing carries; the directory's run to pages of markdown. */
export const MAX_DESCRIPTION = 1_000;
