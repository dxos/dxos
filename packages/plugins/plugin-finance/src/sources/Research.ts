//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

// What a data plugin needs to contribute sources to the research pipeline's ingest and to run it.

export {
  type IngestContext,
  type IngestOptions,
  type ResearchSource as Source,
  type SourceResult,
  builtInSources,
  formatResult,
  ingest,
  ingestInto,
} from './ingest.ts';
export { SourceError, getText } from './http.ts';
export { TICKERS, canonicalTicker } from '../pipeline/tickers.ts';
