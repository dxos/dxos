//
// Copyright 2026 DXOS.org
//

/** The registry's id: the `host` of every listing and the prefix of every key. */
export const REGISTRY_ID = 'registry.modelcontextprotocol.io';

export const REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0/servers';

/** The `_meta` field the registry states a server's status under. */
export const OFFICIAL_META = 'io.modelcontextprotocol.registry/official';

/** The registry's largest page. */
export const PAGE_SIZE = 100;

/** Pages a search reads at most to fill its limit, since many entries need a key or a local process. */
export const MAX_SEARCH_PAGES = 3;

/** Pages counted at most; the registry states no total, and holds tens of thousands of servers. */
export const MAX_COUNT_PAGES = 30;

/** How long a registry page may take. */
export const REGISTRY_TIMEOUT = '20 seconds';

/** How long a server may take to list its tools before its listing goes out with none. */
export const PROBE_TIMEOUT = '6 seconds';

/** How long a tool call may take. */
export const CALL_TIMEOUT = '60 seconds';

/** Longest description a listing carries for the server or for one of its tools. */
export const MAX_DESCRIPTION = 500;
