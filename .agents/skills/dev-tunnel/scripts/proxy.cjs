//
// Copyright 2026 DXOS.org
//

// Preloaded into hostc: `ws` opens its own socket, which skips the proxy-aware agent `NODE_USE_ENV_PROXY` installs.

const https = require('node:https');

const request = https.request;
https.request = (options, ...rest) => {
  if (options && typeof options === 'object' && options.createConnection) {
    const { createConnection: _, ...others } = options;
    return request(others, ...rest);
  }
  return request(options, ...rest);
};
