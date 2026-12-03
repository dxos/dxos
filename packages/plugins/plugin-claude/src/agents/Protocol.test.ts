//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { AcpAgent } from '@dxos/agent-runtime/claude-code';

import * as Protocol from './Protocol.ts';

describe('Protocol', () => {
  // The sidecar sets the variable the agent's MCP config names, and the two are declared apart so the sidecar binary
  // does not load the agent runtime.
  test('the sidecar sets the tools token variable the agent reads', ({ expect }) => {
    expect(Protocol.MCP_TOKEN_ENV).toBe(AcpAgent.TOOLS_TOKEN_ENV);
  });
});
