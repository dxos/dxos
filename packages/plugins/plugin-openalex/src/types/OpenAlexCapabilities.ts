//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

/** What the plugin is made with. */
export type PluginOptions = {
  /** Answers the requests in place of the network, for a story or a test. */
  fetch?: (request: Request) => Promise<Response>;
};
