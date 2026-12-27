//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

/** The rows of a page when neither the request nor the query has a limit. */
export const DEFAULT_LIMIT = 500;

/** The most rows of one page. */
export const MAX_PAGE_ROWS = 1_000;

/** The most bytes of ECHO JSON in one page. */
export const MAX_PAGE_BYTES = 4_000_000;

/** The most requests one query sends to a web API. */
export const MAX_REQUESTS = 50;

/** The most rows a query's own `skip` leaves out of each source. */
export const MAX_SKIP = 10_000;
